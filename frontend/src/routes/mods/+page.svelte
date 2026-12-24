<script lang="ts">
  import MiniPagination from "#lib/components/generic/MiniPagination.svelte";
  import ModCard from "#lib/components/mods/ModCard.svelte";
  import { m } from "#lib/paraglide/messages.js";
  import { Status, UserPermissions, type GameVersionApiV3, type GameVersionApiV3_full, type VersionApiV3, type ProjectApiV3 } from "#lib/scripts/from_backend/DBExtras.ts";
  import { generateProjectSearchEngine } from "#lib/scripts/utils/search.js";
  import { getStatusString, sortCategoriesPublic } from "#lib/scripts/utils/stylizer.ts";
  import Checkbox from "#shadcn/components/ui/checkbox/checkbox.svelte";
  import * as Collapsible from "#shadcn/components/ui/collapsible/index.ts";
  import Input from "#shadcn/components/ui/input/input.svelte";
  import Label from "#shadcn/components/ui/label/label.svelte";
  import * as Select from "#shadcn/components/ui/select/index.ts";
  import * as Tabs from "#shadcn/components/ui/tabs/index.ts";
  import Skeleton from "#shadcn/components/ui/skeleton/skeleton.svelte";
  import { ChevronRightIcon, FunnelIcon, TriangleAlertIcon, DownloadIcon } from "@lucide/svelte";
  import { onMount, tick, untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { Button } from "#lib/shadcn/components/ui/button/index.ts";
  import { getAllowedVersionStatuses } from "#lib/scripts/utils/checkRoles.ts";
  import * as Drawer from "../../lib/shadcn/components/ui/drawer/index.ts";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { Separator } from "../../lib/shadcn/components/ui/separator/index.ts";
  import { getProjectThumbnailUrl, getVersionDownloadUrl } from "../../lib/scripts/utils/api.ts";
  import DownloadButton from "../../lib/components/generic/DownloadButton.svelte";
  import StatusHoverCard from "../../lib/components/generic/StatusHoverCard.svelte";
  import BigPagination from "../../lib/components/generic/BigPagination.svelte";

  const { data: _internal } = $props();
  const {
    pageData: { games, query, startingGame },
    trpc,
    user
  } = $derived(_internal);
  let tooSmall = new MediaQuery("max-width: 768px");
  let isLoading = $state(true);

  // #region Games & GameVersions
  // svelte-ignore state_referenced_locally
  let selectedGameName = $state<string>(startingGame.game.name || ``);
  // svelte-ignore state_referenced_locally
  let selectedGame = $derived.by(() => games?.find((g) => g.name === selectedGameName));
  // svelte-ignore state_referenced_locally
  let gameVersions: GameVersionApiV3_full[] = $state((startingGame.gameVersions as GameVersionApiV3_full[]) || []);
  // svelte-ignore state_referenced_locally
  let selectedGameVersionId = $state<string>(query.gameVersionId || ``);
  let selectedGameVersion = $derived.by(() => gameVersions.find((v) => v.id === parseInt(selectedGameVersionId)));
  // #endregion

  let viewState: `grid` | `list` = $state(`grid`);

  let isFilterStatusVisible = $state(true);
  let isFilterCategoryVisible = $state(true);
  let filterMobileDrawerVisible = $state(false);
  let searchEngine = $state<ReturnType<typeof generateProjectSearchEngine>>();
  // svelte-ignore state_referenced_locally
  let searchQuery = $state(query.searchQuery || ``);
  // svelte-ignore state_referenced_locally
  let availableStatuses: Status[] = $derived.by(() => Array.from(new Set(Array.from(searchEngine?.mods.values() || []).map((result) => result.version.status))));
  // svelte-ignore state_referenced_locally
  let selectedStatuses = $state<Status[]>(query.statuses.length > 0 ? query.statuses : [Status.Verified]);
  let selectedCategories = $state<string[]>([]);
  let filteredMods = $derived.by(() => {
    if (!searchEngine) return [];
    //debugger;
    let searchResults = searchQuery.trim() !== "" ? searchEngine.search(searchQuery) : Array.from(searchEngine.mods.values());
    searchResults = searchResults.filter((result) => {
      if (selectedStatuses && selectedStatuses.length !== 0 && !selectedStatuses.includes(result.version.status)) return false;
      if (selectedCategories && selectedCategories.length !== 0 && !selectedCategories.some((category) => category == result.project.category)) return false;
      return true;
    });
    return searchResults.sort((a, b) => sortCategoriesPublic(a.project, b.project));
  });
  let totalSize = $derived(filteredMods.length);
  let currentPage = $state(1);
  let pageSize = $state(40);
  let filterModsPageView = $derived.by(() => {
    let startIndex = (currentPage - 1) * pageSize;
    let endIndex = startIndex + pageSize;
    return filteredMods.slice(startIndex, endIndex);
  });

  async function fetchMods() {
    if (!selectedGame) return;
    isLoading = true;
    let statusLookup = getAllowedVersionStatuses(user, false, selectedGame.name);
    if (gameVersions.some((v) => v.gameName !== selectedGame.name)) {
      await trpc.v3.games.getGameVersions.query({ gameName: selectedGame.name, includeExtras: `true` }).then((versions) => {
        gameVersions = versions.gameVersions as GameVersionApiV3_full[];
        selectedGameVersionId = gameVersions.find((v: any) => v.defaultVersion)?.id.toString() || ``;
      });
    }
    let mods = await trpc.v3.mods.getMods.query({
      gameName: selectedGame.name,
      gameVersion: selectedGameVersion ? selectedGameVersion.version : undefined,
      status: statusLookup
    });
    searchEngine = generateProjectSearchEngine(mods);
    isLoading = false;
    return mods;
  }

  onMount(async () => {
    isLoading = true;
    fetchMods();
    const storedViewState = localStorage.getItem(`mods-viewState`);
    if (storedViewState === `grid` || storedViewState === `list`) {
      viewState = storedViewState;
    }
  });

  $effect(() => {
    if (availableStatuses.length === 0) return;
    if (availableStatuses.length === 1 && availableStatuses.includes(Status.Verified)) {
      selectedStatuses = [Status.Verified];
      isFilterStatusVisible = false;
    } else {
      isFilterStatusVisible = true;
    }
  });

  $effect(() => {
    if (!selectedGame) return;
    let searchParams = new URLSearchParams();
    if (selectedGame) searchParams.set("game", selectedGame.name);
    if (selectedGameVersion) searchParams.set("gameVersion", selectedGameVersion.id.toString());
    if (selectedCategories.length > 0) searchParams.set("category", selectedCategories.join(","));
    if (searchQuery.trim() !== "") searchParams.set("search", searchQuery);
    if (selectedStatuses.length > 0 && !(selectedStatuses.length === 1 && selectedStatuses[0] === Status.Verified)) {
      searchParams.set("status", selectedStatuses.join(","));
    }
    untrack(() => tick().then(() => goto(`${location.pathname}${searchParams.size > 0 ? `?${searchParams.toString()}` : ""}`, { shallow: true, replace: true, state: page.state })));

    if (currentPage !== 1 && totalSize < pageSize) {
      currentPage = 1;
    }

    localStorage.setItem(`mods-viewState`, viewState);
  });
</script>

{#snippet searchFilter()}
  <div class="flex flex-col gap-2 rounded-md bg-card p-4">
    <div class="flex w-full flex-row gap-2">
      <Tabs.Root class="w-full" bind:value={viewState}>
        <Tabs.List class="w-full">
          <Tabs.Trigger value="grid">{m[`search.grid`]()}</Tabs.Trigger>
          <Tabs.Trigger value="list">{m[`search.list`]()}</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
    </div>
    <div class="flex w-full flex-row gap-2">
      <Input bind:value={searchQuery} placeholder={m[`search.placeholder`]()} />
      {#if tooSmall.current}
        <Button variant="outline" onclick={() => (filterMobileDrawerVisible = true)}>
          <FunnelIcon class="h-4 w-4" />
          <span class="sr-only">{m[`search.showFilters`]()}</span>
        </Button>
      {/if}
    </div>
    <div class="flex-col-center">
      <MiniPagination bind:totalCount={totalSize} bind:selectedPageSize={pageSize} bind:currentPage />
    </div>
  </div>
{/snippet}

{#snippet gameFilter()}
  <div class="flex flex-col gap-4 rounded-md bg-card p-4">
    <span>
      <Label class="px-1 pb-2">{m[`common.game`]()}</Label>
      <Select.Root type="single" bind:value={selectedGameName} onValueChange={fetchMods}>
        <Select.Trigger class="w-full">{selectedGame?.displayName}</Select.Trigger>
        <Select.Content>
          {#each games as game}
            <Select.Item value={game.name}>{game.displayName}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
    </span>
    {#if selectedGame}
      <span>
        <Label class="px-1 pb-2">{m[`common.gameVersion`]()}</Label>
        <Select.Root type="single" bind:value={selectedGameVersionId} onValueChange={fetchMods}>
          <Select.Trigger class="w-full">{selectedGameVersion?.version || m[`common.all`]()}</Select.Trigger>
          <Select.Content>
            <Select.Item value={``}>{m[`common.all`]()}</Select.Item>
            {#each gameVersions as version}
              <Select.Item value={version.id.toString()}>{version.version}</Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>
      </span>
    {/if}
    {#if selectedGameVersion?.isDeprecated}
      <div class="flex flex-col gap-2 rounded-md bg-orange-800/20 px-4 py-2">
        <div class="flex flex-row items-center gap-2">
          <TriangleAlertIcon class="mx-1 h-16 w-16 text-amber-500" />
          <span class="text-base/tight text-amber-500">{m[`mods.deprecatedVersionWarning`]()}</span>
        </div>
        <span class="text-xs text-orange-300">{m[`mods.deprecatedVersionWarningDescription`]()}</span>
      </div>
    {/if}
    {#if selectedGameVersion?.promoArtUrl}
      <img src={selectedGameVersion.promoArtUrl} alt="Promo Art" class="w-full rounded-md" />
    {/if}
  </div>
{/snippet}

{#snippet statusFilter()}
  <Collapsible.Root bind:open={isFilterStatusVisible}>
    <div class="flex w-full min-w-62 flex-col rounded-md bg-card px-4 py-2">
      <Collapsible.Trigger class="flex w-full items-center justify-between">
        <span class="text-lg font-semibold">{m[`common.dataTable.status`]()}</span>
        <ChevronRightIcon class="h-4 w-4 transition-transform {isFilterStatusVisible ? `rotate-90` : ``}" />
      </Collapsible.Trigger>
      <Collapsible.Content class="my-2">
        {#each availableStatuses.sort((a, b) => b.localeCompare(a)) as status}
          <div class="flex items-center space-x-2 py-1">
            <Checkbox
              onCheckedChange={(e) => {
                if (e) {
                  selectedStatuses.push(status);
                  selectedStatuses = [...new Set(selectedStatuses)]; // Ensure uniqueness & force reactivity
                } else {
                  selectedStatuses = selectedStatuses.filter((f) => f !== status);
                }
              }}
              checked={selectedStatuses.includes(status)}
              value={status}
              id={status}
            />
            <Label for={status}>{getStatusString(status)}</Label>
          </div>
        {/each}
      </Collapsible.Content>
    </div>
  </Collapsible.Root>
{/snippet}

{#snippet categoryFilter()}
  <Collapsible.Root bind:open={isFilterCategoryVisible}>
    <div class="flex w-full min-w-62 flex-col rounded-md bg-card px-4 py-2">
      <Collapsible.Trigger class="flex w-full items-center justify-between">
        <span class="text-lg font-semibold">{m[`common.dataTable.category`]()}</span>
        <ChevronRightIcon class="h-4 w-4 transition-transform {isFilterCategoryVisible ? `rotate-90` : ``}" />
      </Collapsible.Trigger>
      <Collapsible.Content class="my-2">
        {#each selectedGame?.categories as category}
          <div class="flex items-center space-x-2 py-1">
            <Checkbox
              onCheckedChange={(e) => {
                if (e) {
                  selectedCategories.push(category);
                  selectedCategories = [...new Set(selectedCategories)]; // Ensure uniqueness & force reactivity
                } else {
                  selectedCategories = selectedCategories.filter((f) => f !== category);
                }
              }}
              checked={selectedCategories.includes(category)}
              value={category}
              id={category}
            />
            <Label for={category}>{category}</Label>
          </div>
        {/each}
      </Collapsible.Content>
    </div>
  </Collapsible.Root>
{/snippet}

{#snippet tableView(mods: { project: ProjectApiV3; version: VersionApiV3 }[])}
  {const seperatedByCategory: Record<string, { project: ProjectApiV3; version: VersionApiV3 }[]> = $derived(mods.reduce((acc, mod) => {
    const category = mod.project.category ?? "Uncategorized";
    if (!acc[category]) acc[category] = [];
    acc[category].push(mod);
    return acc;
  }, {} as Record<string, { project: ProjectApiV3; version: VersionApiV3 }[]>))}
  <div>
    <style>
      @scope {
        thead {
          font-weight: bold;
          padding: 0.5rem;
        }
        th {
          background-color: #2c2c2c80;
          padding: 0.5rem;
        }
        th:first-child {
          border-top-left-radius: 0.5rem;
        }
        th:last-child {
          border-top-right-radius: 0.5rem;
        }
        tr:nth-child(even) {
          background-color: #2c2c2c40;
        }
      }
    </style>
    <table class="w-full">
      <thead>
        <tr>
          <th><!-- icon --></th>
          <th><p>{m[`common.mod`]()}</p></th>
          <th><p>{m[`common.version`]()}</p></th>
          <th><p>{m[`common.dataTable.summary`]()}</p></th>
          <th><!-- actions --></th>
        </tr>
      </thead>
      <tbody>
        {#each Object.entries(seperatedByCategory) as [category, mods]}
          <tr>
            <td colspan="5" class="font-bold text-lg pl-2 py-1">{category}</td>
          </tr>
          {#each mods as mod}
            <tr>
              <td class="min-[500px]:w-15 max-[500px]:opacity-0">
                <img src={getProjectThumbnailUrl(mod.project)} alt="icon" class="m-1 h-12 w-12 rounded-md" />
              </td>
              <td>
                <a href={`/mods/${mod.project.id}`} class="text-base font-bold text-wrap not-sm:max-w-16 min-[300px]:break-all">
                  {mod.project.name}
                  {#if mod.version.status !== Status.Verified}
                    <StatusHoverCard type="mod" status={mod.version.status} />
                  {/if}
                </a>
              </td>
              <td><p class="px-2 text-center">{mod.version.semver}</p></td>
              <td><p class="line-clamp-1 text-ellipsis">{mod.project.summary}</p></td>
              <td><DownloadButton class="size-9 mr-2" href={getVersionDownloadUrl(mod.version)} status={mod.version.status} downloadType="mod"><DownloadIcon /></DownloadButton></td>
            </tr>
          {/each}
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

<div class="m-auto mb-4 flex max-w-[95%] flex-row gap-4 not-md:flex-col">
  <!-- left filter/search bar -->
  {#if !tooSmall.current}
    <div class="flex w-64 flex-col gap-2">
      {@render gameFilter()}
      {@render searchFilter()}
      {@render categoryFilter()}
      {@render statusFilter()}
    </div>
  {:else}
    <div class="m-auto flex w-full max-w-84 flex-col gap-2">
      {@render gameFilter()}
      {@render searchFilter()}
    </div>
  {/if}
  <!-- right content area -->
  <div class="flex flex-1 flex-row flex-wrap items-start justify-center-safe gap-4">
    {#if !isLoading}
      {#if viewState == `grid`}
        {#each filterModsPageView as mod}
          <ModCard project={mod.project} version={mod.version} gameDisplayName={selectedGame?.displayName} />
        {/each}
      {:else if viewState == `list`}
        {@render tableView(filterModsPageView)}
      {/if}
      <BigPagination bind:totalItems={totalSize} bind:selectedPageSize={pageSize} bind:currentPage />
    {:else}
      {#each { length: pageSize }}
        <Skeleton class="h-64 w-84 rounded-md" />
      {/each}
    {/if}
  </div>
  {#if tooSmall.current}
    <div class="flex w-full flex-col items-center justify-center gap-2">
      <Separator />

      <MiniPagination bind:totalCount={totalSize} bind:selectedPageSize={pageSize} bind:currentPage />
    </div>
  {/if}
</div>

<Drawer.Root bind:open={filterMobileDrawerVisible}>
  <Drawer.Content>
    <div class="h-full overflow-y-auto pr-4">
      {@render categoryFilter()}
      {@render statusFilter()}
    </div>
  </Drawer.Content>
</Drawer.Root>
