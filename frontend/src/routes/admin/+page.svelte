<script lang="ts">
  import { AlertType, UserPermissions, WebhookLogType, type GameVersionApiV3_full, type UserApiV3 } from "#lib/scripts/from_backend/DBExtras.js";
  import * as Tabs from "#shadcn/components/ui/tabs/index.js";
  import * as Select from "#shadcn/components/ui/select";
  import * as Accordion from "#shadcn/components/ui/accordion/index.js";
  import Label from "#shadcn/components/ui/label/label.svelte";
  import Input from "#shadcn/components/ui/input/input.svelte";
  import { Textarea } from "#shadcn/components/ui/textarea";
  import { Button } from "#shadcn/components/ui/button";
  import { Checkbox } from "#shadcn/components/ui/checkbox";
  import { toast } from "svelte-sonner";
  import { RefreshCwIcon, PlusIcon, PencilLine, TrashIcon } from "@lucide/svelte";
  import { Dialog, DialogContent, DialogHeader } from "#shadcn/components/ui/dialog/index.js";
  import { checkRoles } from "#lib/scripts/utils/checkRoles.js";
  import { onMount, tick, untrack } from "svelte";
  import { getVersionDecompUrl, getVersionManifestUrl, parseErrorMessage } from "#lib/scripts/utils/api.js";
  import ModCard from "#lib/components/mods/ModCard.svelte";
  import ModCompactCard from "#lib/components/mods/ModCompactCard.svelte";
  import ApprovalDialog from "#lib/components/dialogs/ApprovalDialog.svelte";
  import CodeDialog from "#lib/components/dialogs/CodeDialog.svelte";
  import debounce from "debounce";
  import { refreshAll, goto } from "$app/navigation";
  import { page } from "$app/state";
  import { SemVer } from "semver";
  import RolesEditorDialog from "../../lib/components/dialogs/RolesEditorDialog.svelte";

  const { data: _internal } = $props();
  // svelte-ignore state_referenced_locally
  const { user, trpc } = $derived(_internal);
  let currentTab = $state("unpicked");
  let isDev = $state(import.meta.env.DEV);

  onMount(() => {
    const urlParams = new URLSearchParams(location.search);
    const tabParam = urlParams.get("tab");
    if (tabParam) {
      currentTab = tabParam;
    }
  });

  $effect(() => {
    if (currentTab === "unpicked") {
      return;
    }
    let searchParams = new URLSearchParams();
    searchParams.set("tab", currentTab);
    //console.log(`Updating URL to reflect current tab: ${currentTab}`);
    untrack(() => tick().then(() => goto(`${location.pathname}${searchParams.size > 0 ? `?${searchParams.toString()}` : ""}`, { shallow: true, replace: true, state: page.state })));
  });

  // #region Admin Logs
  let adminLogs: { timestamp: Date; level: string; message: string }[] = $state([]);
  let ALselectedLogLevel = $state("");
  let ALisConnected = $state(false);
  let ALcurrentSubscription: ReturnType<typeof trpc.internal.admin.dev.subscribeAdminLogs.subscribe> | null = null;
  function fetchAdminLogs() {
    trpc.internal.admin.dev.getAdminLogs
      .query()
      .then((logs) => {
        adminLogs = logs;
        toast.success("Admin logs fetched.");
      })
      .catch((err) => {
        console.error(err);
        toast.error("Failed to fetch admin logs.", { description: parseErrorMessage(err) });
      });
  }

  function subscribeAdminLogs() {
    ALcurrentSubscription = trpc.internal.admin.dev.subscribeAdminLogs.subscribe(undefined, {
      onData(log) {
        adminLogs = [{ timestamp: new Date(), level: log.level, message: log.message }, ...adminLogs];
      },
      onError(err) {
        console.error(err);
        toast.error("Failed to subscribe to admin logs.", { description: parseErrorMessage(err) });
      },
      onStarted() {
        ALisConnected = true;
      },
      onStopped() {
        ALisConnected = false;
      }
    });
  }

  function unsubscribeAdminLogs() {
    if (ALcurrentSubscription) {
      ALcurrentSubscription.unsubscribe();
      ALcurrentSubscription = null;
      ALisConnected = false;
    }
  }
  // #endregion

  // #region Admin Status
  async function getAdminStatus() {
    return await trpc.internal.status.adminStatus
      .query()
      .then((status) => {
        return status;
      })
      .catch((err) => {
        console.error(err);
        toast.error("Failed to fetch admin status.", { description: parseErrorMessage(err) });
        return undefined;
      });
  }
  // #endregion

  // #region User Management
  let userRoleEditDialog: RolesEditorDialog;
  // #endregion

  // #region Game Management
  let games: Exclude<Awaited<ReturnType<typeof fetchGames>>, never[]> = $state([]);
  let gameVersions: Record<string, GameVersionApiV3_full[]> = $state({});
  let selectedGame = $derived.by(() => games.find((game) => game.name === selectedGameName));
  let selectedGameName: string = $state("");
  let selectedGameCanVersion = $derived.by(() => checkRoles(user, [UserPermissions.Game_EditVersions], selectedGame?.name));
  let selectedGameCanEdit = $derived.by(() => checkRoles(user, [UserPermissions.Game_Edit], selectedGame?.name));
  async function fetchGames() {
    let showExtra = checkRoles(user, [UserPermissions.Game_ViewExtras]);
    return await trpc.v3.games.getGames
      .query({ includeExtras: showExtra.toString() })
      .then(async (fetchedGames) => {
        games = fetchedGames;
        for (const game of games) {
          await trpc.v3.games.getGameVersions
            .query({ gameName: game.name, includeExtras: `true` })
            .then((res) => {
              gameVersions[game.name] = res.gameVersions as GameVersionApiV3_full[];
            })
            .catch((err) => {
              console.error(err);
              toast.error(`Failed to fetch versions for ${game.displayName}.`, { description: parseErrorMessage(err) });
            });
        }
        return fetchedGames;
      })
      .catch((err) => {
        console.error(err);
        toast.error("Failed to fetch games.", { description: parseErrorMessage(err) });
        return [];
      });
  }

  onMount(async () => {
    await fetchGames();
    selectedGameName = games.find((game) => game.isDefault)?.name ?? "";
  });
  // #endregion

  // dialogs
  let createGameDialogOpen = $state(false);
  let newGameName = $state("");
  let newGameDisplayName = $state("");

  let createVersionDialogOpen = $state(false);
  let createVersionVersion = $state("");

  let createWebhookDialogOpen = $state(false);
  let newWebhookUrl = $state("");
  let newWebhookTypes: WebhookLogType[] = $state([]);
  let newWebhookIsAsset = $state(false);

  let editWebhookDialogOpen = $state(false);
  let editWebhookId = $state("");
  let editWebhookTypes: WebhookLogType[] = $state([]);
  let editWebhookIsAsset = $state(false);

  let setGroupNameDialogOpen = $state(false);
  let setGroupNameVersionId = $state(-1);
  let setGroupNameValue = $state("");

  let confirmBulkChangeDialogOpen = $state(false);
  let confirmBulkChangeChanges = $state([]);
  let confirmBulkChangeConfirmAction = $state(() => {});

  // #endregion
  // #region Bulk Mod Actions (depends on Game Management)
  let modsEligibleForBulkAction: Awaited<ReturnType<typeof fetchModsEligibleForBulkAction>> = $state([]);
  let baSelectedGameName = $state("");
  let baSelectedGame = $derived.by(() => games.find((game) => game.name === baSelectedGameName));
  let baSelectedGameVersionToId = $state("");
  let baSelectedGameVersionFromId = $state("");
  let baSelectedGameVersionTo = $derived.by(() => gameVersions[baSelectedGameName]?.find((v) => v.id === parseInt(baSelectedGameVersionToId)));
  let baSelectedGameVersionFrom = $derived.by(() => gameVersions[baSelectedGameName]?.find((v) => v.id === parseInt(baSelectedGameVersionFromId)));
  let baSelectedVersionIds = $state<number[]>([]);
  async function fetchModsEligibleForBulkAction() {
    return await trpc.v3.mods.getMods
      .query({
        gameName: baSelectedGameName,
        gameVersion: baSelectedGameVersionFrom?.version
      })
      .then((res) => {
        modsEligibleForBulkAction = res;
        return res;
      })
      .catch((err) => {
        console.error(err);
        toast.error("Failed to fetch mods eligible for bulk action.", { description: parseErrorMessage(err) });
        return [];
      });
  }

  async function baEditSelectedMods() {
    if (!baSelectedGameVersionTo) {
      toast.error("Please select a target game version.");
      return;
    }
    if (baSelectedVersionIds.length === 0) {
      toast.error("Please select at least one mod to apply the bulk change.");
      return;
    }
    let confirmString = `Are you sure you want to apply this bulk change to ${baSelectedVersionIds.length} mods?\n\n${baSelectedVersionIds
      .map((modId) => {
        let mod = modsEligibleForBulkAction.find((mod) => mod.version.id === modId);
        return `${mod?.project?.name} ${mod?.version?.semver} | Add ${baSelectedGameVersionTo?.version} to array of ${mod?.version?.supportedGameVersions.length} other GVs.`;
      })
      .join("\n")}`;
    if (!confirm(confirmString)) {
      return;
    }
    let promises = [];
    for (const modId of baSelectedVersionIds) {
      let version = modsEligibleForBulkAction.find((mod) => mod.version.id === modId)?.version;
      debugger;
      let gameVersionIds = version?.supportedGameVersions.map((gv) => gv.id) ?? [];
      if (gameVersionIds.length === 0) {
        toast.error(`Mod with ID ${modId} does not have any supported game versions. Skipping.`);
        continue;
      }
      promises.push(
        trpc.internal.updateThings.version.updateVersion
          .mutate({
            id: modId,
            data: {
              supportedGameVersionIds: [...gameVersionIds, baSelectedGameVersionTo.id]
            }
          })
          .catch((err) => {
            console.error(`Failed to update mod ${modId}:`, err);
            toast.error(`Failed to update mod with ID ${modId}.`, { description: parseErrorMessage(err) });
          })
      );
    }
    toast.promise(Promise.all(promises), {
      loading: "Updating mods...",
      success: (data) => {
        return `Successfully updated ${data.length} mods.`;
      },
      error: "Failed to update some or all selected mods."
    });
  }
  // #endregion

  // #region Approval Queue
  let approvalDialog: ApprovalDialog;
  let codeDialog: CodeDialog;
  let aqSelectedGameName = $state("");
  let aqSelectedGame = $derived.by(() => games.find((game) => game.name === aqSelectedGameName));
  let aqModsInApprovalQueue: Awaited<ReturnType<typeof fetchApprovalQueue>> = $state([]);
  let aqSelectedGameVersionString = $state("All Versions");
  async function fetchApprovalQueue() {
    if (!aqSelectedGameName) {
      toast.error("Please select a game to view its approval queue.");
      return [];
    }
    return await trpc.internal.getThings.approvalQueueVersions
      .query({ gameName: aqSelectedGameName })
      .then((res) => {
        aqModsInApprovalQueue = res;
        return res;
      })
      .catch((err) => {
        console.error(err);
        toast.error("Failed to fetch approval queue.", { description: parseErrorMessage(err) });
        return [];
      });
  }
  // #endregion
</script>

{#snippet manualDeleteMenu()}
  {let deleteUserId = $state("")}
  {let thingType: "asset" | "project" | "version" = $state(`asset`)}
  <Tabs.Root bind:value={thingType}>
    <Tabs.List class="m-auto">
      <Tabs.Trigger value="asset">Asset</Tabs.Trigger>
      <Tabs.Trigger value="project">Project</Tabs.Trigger>
      <Tabs.Trigger value="version">Version</Tabs.Trigger>
    </Tabs.List>
  </Tabs.Root>
  <div class="flex flex-col">
    <Label class="mt-4 mb-2">Target ID</Label>
    <Input type="number" bind:value={deleteUserId} placeholder="User ID" />
  </div>
  <Button
    onclick={() => {
      let parsedUserId = parseInt(deleteUserId);
      if (!parsedUserId || isNaN(parsedUserId)) {
        toast.error("Please enter a valid ID.");
        return;
      }
      if (!thingType) {
        toast.error("Please select a type to delete.");
        return;
      }

      trpc.internal.admin.dev.deleteThing
        .mutate({ id: parsedUserId, thingType })
        .then(() => {
          toast.success("Successfully deleted.");
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to delete.", { description: parseErrorMessage(err) });
        });
    }}
    class="mt-4 mb-2 w-full">Delete</Button
  >
{/snippet}

{#snippet manualWebhookTestMenu()}
  {let webhookTestId = $state("")}
  {let webhookType: WebhookLogType = $state(WebhookLogType.AddedToQueueAsset)}
  {let thingType: "asset" | "project" | "version" = $state(`asset`)}
  <Tabs.Root bind:value={thingType}>
    <Tabs.List class="m-auto">
      <Tabs.Trigger value="asset">Asset</Tabs.Trigger>
      <Tabs.Trigger value="project">Project</Tabs.Trigger>
      <Tabs.Trigger value="version">Version</Tabs.Trigger>
    </Tabs.List>
  </Tabs.Root>
  <div class="flex flex-col">
    <Label class="mt-4 mb-2">Target ID</Label>
    <Input type="number" bind:value={webhookTestId} placeholder="User ID" />
  </div>
  <div class="flex flex-col">
    <Label class="mt-4 mb-2">Webhook Type</Label>
    <Select.Root type="single" bind:value={webhookType}>
      <Select.Trigger class="w-full">
        {webhookType}
      </Select.Trigger>
      <Select.Content>
        {#each Object.values(WebhookLogType) as type}
          <Select.Item value={type}>{type}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </div>
  <Button
    onclick={() => {
      let parsedUserId = parseInt(webhookTestId);
      if (!parsedUserId || isNaN(parsedUserId)) {
        toast.error("Please enter a valid ID.");
        return;
      }
      if (!thingType) {
        toast.error("Please select a type to test webhook for.");
        return;
      }

      // trpc.internal.admin.dev.testWebhook
      //   .mutate({ id: parsedUserId, thingType: thingType })
      //   .then(() => {
      //     toast.success("Successfully tested webhook.");
      //   })
      //   .catch((err) => {
      //     console.error(err);
      //     toast.error("Failed to test webhook.", { description: parseErrorMessage(err) });
      //   });
    }}
    class="mt-4 mb-2 w-full">Test Webhook</Button
  >
{/snippet}

{#snippet manualOneShotButtons()}
  <Button
    variant="destructive"
    disabled={!isDev}
    onclick={() => {
      trpc.internal.admin.dev.importFakeData
        .mutate()
        .then(() => {
          toast.success("Fake data import started.");
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to start fake data import.", { description: parseErrorMessage(err) });
        });
    }}>Import Fake Data</Button
  >
  <Button
    variant="outline"
    disabled={!checkRoles(user, { hasAllOf: [UserPermissions.Administrative_Tasks, UserPermissions.Users_EditAll] })}
    onclick={() => {
      trpc.internal.admin.dev.impersonateTestUser
        .mutate()
        .then(() => {
          toast.success("Impersonated test user successfully.");
          window.location.reload();
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to impersonate test user.", { description: parseErrorMessage(err) });
        });
    }}>Impersonate Test User</Button
  >
  <Button
    variant="outline"
    disabled={!checkRoles(user, { hasAllOf: [UserPermissions.Administrative_Tasks, UserPermissions.Users_EditAll] })}
    onclick={() => {
      trpc.internal.admin.dev.impersonateBSMGModdersUser
        .mutate()
        .then(() => {
          toast.success("Impersonated modder user successfully.");
          window.location.reload();
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to impersonate modder user.", { description: parseErrorMessage(err) });
        });
    }}>Impersonate Modder User</Button
  >
  <Button
    variant="destructive"
    onclick={() => {
      trpc.internal.admin.dev.recalcAutomaticStatusChangeTimes
        .mutate()
        .then(() => {
          toast.success("Automatic status change times recalculated successfully.");
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to recalculate automatic status change times.", { description: parseErrorMessage(err) });
        });
    }}>Recalc Automatic Status Change Times</Button
  >
  <Button
    variant="outline"
    onclick={() => {
      trpc.internal.admin.dev.exportDB
        .mutate()
        .then(() => {
          toast.success("Database export started.");
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to start database export.", { description: parseErrorMessage(err) });
        });
    }}>Export Database</Button
  >
{/snippet}

{#snippet userSearch()}
  {let userSearchQuery = $state("")}
  {let userSearchResults: Awaited<ReturnType<typeof trpc.internal.admin.user.searchUsers.query>> = $state([])}
  <div class="m-auto flex w-full flex-col items-center gap-4 p-4">
    <div class="flex w-sm flex-col items-center justify-center rounded-lg bg-accent p-4">
      <Input
        placeholder="Search by username or ID..."
        bind:value={userSearchQuery}
        class=""
        oninput={debounce(async () => {
          if (userSearchQuery.trim().length === 0) {
            userSearchResults = [];
            return [];
          }
          return await trpc.internal.admin.user.searchUsers.query({ query: userSearchQuery }).then((res) => {
            userSearchResults = res;
            return res;
          });
        }, 500)}
      />
    </div>
    <table class="w-full table-auto">
      <thead>
        <tr>
          <th></th>
          <th>User ID</th>
          <th>Username</th>
          <th>Display Name</th>
          <th>GitHub ID</th>
          <th>Discord ID</th>
          <th>Roles</th>
        </tr>
      </thead>
      <tbody>
        {#each userSearchResults as user}
          <tr>
            <td class="w-12"><img src={user.avatarUrl} alt="Avatar" class="h-8 w-8 rounded-full" /></td>
            <td><a href="/users/{user.id}">{user.id}</a></td>
            <td>{user.username}</td>
            <td>{user.displayName}</td>
            <td>{user.githubId ?? "N/A"}</td>
            <td>{user.discordId ?? "N/A"}</td>
            <td>
              <div class="flex flex-row items-center gap-4">
                <div class="flex max-h-32 w-full scrollbar-thin flex-row flex-wrap gap-1 overflow-y-scroll">
                  {#each user.permissions.sitewide as perm}
                    <span class="rounded bg-secondary px-2 py-1">{perm}</span>
                  {/each}
                  {#each Object.entries(user.permissions.perGame) as [game, perms]}
                    {#each perms as perm}
                      <span class="rounded bg-secondary px-2 py-1">{game}: {perm}</span>
                    {/each}
                  {/each}
                </div>
                <Button
                  size="icon"
                  variant="outline"
                  onclick={() => {
                    userRoleEditDialog.showDialog(user, games);
                  }}
                >
                  <PencilLine />
                </Button>
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

<div class="m-auto flex flex-col justify-center gap-4 p-4">
  <div class="m-auto flex flex-col justify-center text-center">
    <div class="text-3xl">Admin Panel</div>
    {#await getAdminStatus()}
      <p class="text-sm text-muted-foreground">Loading Admin Data...</p>
    {:then adminStatus}
      {#if adminStatus}
        <p class="text-sm text-muted-foreground">
          Database Status: {adminStatus.dbConnectionOK ?? `Unknown`} | Hash:
          <a target="_blank" href="https://github.com/Saeraphinx/BadModelSaber/commit/{adminStatus.version}">{adminStatus.version}</a>
          | Signed in as {adminStatus.discordTokenUser?.username}#{adminStatus.discordTokenUser?.discriminator}
        </p>
      {:else}
        <p class="text-sm text-red-500">Unable to fetch admin status.</p>
      {/if}
    {:catch}
      <p class="text-sm text-red-500">Unable to fetch admin status.</p>
    {/await}
  </div>
  <Tabs.Root bind:value={currentTab}>
    <Tabs.List class="m-auto" variant="line">
      {#if checkRoles(user, [UserPermissions.Administrative_Tasks])}
        <Tabs.Trigger value="logs">Admin Logs</Tabs.Trigger>
        <Tabs.Trigger value="manual">Manual Operations</Tabs.Trigger>
      {/if}
      {#if checkRoles(user, [UserPermissions.Users_EditAll, UserPermissions.Users_Ban, UserPermissions.Users_EditAllRoles])}
        <Tabs.Trigger value="users">User Management</Tabs.Trigger>
      {/if}
      {#if checkRoles(user, [UserPermissions.Game_Create, UserPermissions.Game_Edit, UserPermissions.Game_EditVersions, UserPermissions.Game_ViewExtras], `any`)}
        <Tabs.Trigger value="games">Game Management</Tabs.Trigger>
      {/if}
      {#if checkRoles(user, [UserPermissions.Mods_Approval], `any`)}
        <Tabs.Trigger value="bulkactions">Bulk Actions (Mods)</Tabs.Trigger>
        <Tabs.Trigger value="approval">Approval Queue (Mods)</Tabs.Trigger>
      {/if}
    </Tabs.List>
    <!-- Admin Logs Panel -->
    <Tabs.Content value="logs">
      <div class="flex flex-col items-center rounded-lg bg-accent p-4">
        <div class="flex flex-row gap-2">
          <p class="text-2xl">Admin Logs</p>
          <Button variant="outline" onclick={fetchAdminLogs} disabled={ALisConnected}>Get Last 15 Minutes</Button>
          <Button onclick={ALisConnected ? unsubscribeAdminLogs : subscribeAdminLogs}>
            {ALisConnected ? "Unsubscribe" : "Subscribe"}
          </Button>
        </div>
        <div class="bg-background-secondary h-[400px] w-full overflow-x-hidden overflow-y-scroll rounded-lg p-2 text-wrap wrap-anywhere">
          {#if adminLogs.length >= 1}
            {#each adminLogs as log}
              <div class="mb-2 flex flex-row">
                {#if log.level === "error"}
                  <p class="font-mono text-red-500"><strong>[{new Date(log.timestamp).toLocaleString()}] [{log.level.toUpperCase()}]</strong> {log.message}</p>
                {:else if log.level === "warn"}
                  <p class="font-mono text-yellow-500"><strong>[{new Date(log.timestamp).toLocaleString()}] [{log.level.toUpperCase()}]</strong> {log.message}</p>
                {:else}
                  <p class="font-mono"><strong>[{new Date(log.timestamp).toLocaleString()}] [{log.level.toUpperCase()}]</strong> {log.message}</p>
                {/if}
              </div>
            {/each}
          {:else}
            <div class="flex h-full flex-col items-center justify-center">
              {#if ALisConnected}
                <p>Waiting for new logs...</p>
              {:else}
                <p>No logs to display. Click the refresh button to load logs.</p>
              {/if}
            </div>
          {/if}
        </div>
      </div>
    </Tabs.Content>
    <!-- Manual Operations Panel -->
    <Tabs.Content value="manual">
      <div class="flex flex-row flex-wrap justify-center gap-4">
        <div class="flex w-[400px] flex-col items-center justify-center rounded-lg bg-accent p-4">
          <p class="p-2 text-2xl">Manual Operations</p>
          <Tabs.Root value="roles" class="w-full">
            <Tabs.List class="m-auto">
              <!-- <Tabs.Trigger disabled value="alerts">Alerts</Tabs.Trigger>
              <Tabs.Trigger disabled value="requests">Requests</Tabs.Trigger> -->
              <Tabs.Trigger value="delete">Delete</Tabs.Trigger>
              <!-- <Tabs.Trigger value="webhook">Test Webhook</Tabs.Trigger> -->
            </Tabs.List>
            <Tabs.Content value="delete">
              {@render manualDeleteMenu()}
            </Tabs.Content>
            <!-- <Tabs.Content value="webhook">
              {@render manualWebhookTestMenu()}
            </Tabs.Content> -->
          </Tabs.Root>
        </div>
        <div class="flex w-[300px] flex-col items-center gap-4 rounded-lg bg-accent p-4">
          <p class="text-2xl">One-Shots</p>
          {@render manualOneShotButtons()}
        </div>
      </div>
    </Tabs.Content>
    <Tabs.Content value="users">
      {@render userSearch()}
    </Tabs.Content>
    <Tabs.Content value="games">
      <div class="m-auto flex w-[400px] flex-col items-center justify-center rounded-lg bg-accent p-4">
        <p class="p-2 text-2xl">Selected Game</p>
        <div class="flex flex-row gap-1">
          <Select.Root type="single" bind:value={selectedGameName}>
            <Select.Trigger class="w-[180px]">{selectedGame?.displayName ?? `Select a game...`}</Select.Trigger>
            <Select.Content>
              {#each games as game}
                <Select.Item value={game.name}>{game.displayName}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
          <Button
            variant="outline"
            size="icon"
            onclick={() => {
              fetchGames();
              toast.success("Games fetched.");
            }}><RefreshCwIcon /></Button
          >
          {#if checkRoles(user, [UserPermissions.Game_Create])}
            <Button variant="default" size="icon" onclick={() => (createGameDialogOpen = true)}><PlusIcon /></Button>
          {/if}
        </div>
      </div>
      {#if selectedGame}
        <Tabs.Root class="mt-2" value="details">
          <Tabs.List class="m-auto">
            <Tabs.Trigger value="details">Details</Tabs.Trigger>
            {#if selectedGameCanVersion}
              <Tabs.Trigger value="versions">Versions</Tabs.Trigger>
            {/if}
            {#if selectedGameCanEdit}
              <Tabs.Trigger value="webhooks">Webhooks</Tabs.Trigger>
            {/if}
          </Tabs.List>
          <Tabs.Content value="details">
            <div class="flex flex-col items-center rounded-lg bg-accent p-4">
              <p><strong>Name:</strong> {selectedGame.name}</p>
              <p><strong>Display Name:</strong> {selectedGame.displayName}</p>
              <p><strong>Platforms:</strong> {selectedGame.platforms.join(", ")}</p>
              <p><strong>Categories:</strong> {selectedGame.categories.join(", ")}</p>
              <p><strong>Is Default:</strong> {selectedGame.isDefault ? "Yes" : "No"}</p>
            </div>
          </Tabs.Content>
          <Tabs.Content value="versions" class="flex flex-col items-center">
            <div class="mb-4 flex flex-row gap-2">
              <Button variant="default" onclick={() => (createVersionDialogOpen = true)}><PlusIcon />Create New Version</Button>
            </div>
            <table class="m-auto w-full table-auto">
              <thead>
                <tr>
                  <th>Version ID</th>
                  <th>Version</th>
                  <th>Default</th>
                  <th>Deprecated</th>
                  <th>Group</th>
                  <th>Created At</th>
                  <th>Updated At</th>
                </tr>
              </thead>
              <tbody>
                {#each gameVersions[selectedGame.name] ?? [] as version}
                  <tr>
                    <td>{version.id}</td>
                    <td>{version.version}</td>
                    <td>
                      <Button
                        variant={version.isDefault ? "default" : "outline"}
                        disabled={version.isDefault}
                        onclick={() => {
                          trpc.internal.admin.game.setDefaultVersion
                            .mutate({ gameName: selectedGame.name, versionId: version.id })
                            .then(() => {
                              toast.success(`Version ${version.version} set as default.`);
                              fetchGames();
                            })
                            .catch((err) => {
                              console.error(err);
                              toast.error(`Failed to set version ${version.version} as default. ${parseErrorMessage(err)}`);
                            });
                        }}
                      >
                        {version.isDefault ? "Default" : "Set as Default"}
                      </Button>
                    </td>
                    <td>
                      <Button
                        variant={!version.isDeprecated ? "default" : "outline"}
                        onclick={() => {
                          trpc.internal.admin.game.setVersionDeprecated
                            .mutate({ gameName: selectedGame.name, versionId: version.id, isDeprecated: !version.isDeprecated })
                            .then(() => {
                              toast.success(`Version ${version.version} deprecated set to ${!version.isDeprecated}.`);
                              fetchGames();
                            })
                            .catch((err) => {
                              console.error(err);
                              toast.error(`Failed to set version ${version.version} deprecation. ${parseErrorMessage(err)}`);
                            });
                        }}
                      >
                        {version.isDeprecated ? "Deprecated" : "Supported"}
                      </Button>
                    </td>
                    <td>
                      <div class="flex flex-row items-center justify-center">
                        {version.groupName ?? "N/A"}<Button
                          size="icon"
                          class="ml-2"
                          variant="outline"
                          onclick={() => {
                            setGroupNameVersionId = version.id;
                            setGroupNameValue = version.groupName ?? "";
                            setGroupNameDialogOpen = true;
                          }}><PencilLine /></Button
                        >
                      </div>
                    </td>
                    <td>{`${new Date(version.createdAt).toLocaleString()}`}</td>
                    <td>{`${new Date(version.updatedAt).toLocaleString()}`}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </Tabs.Content>

          <Tabs.Content value="webhooks" class="flex flex-col items-center">
            <Button variant="default" class="mb-4" onclick={() => (createWebhookDialogOpen = true)}><PlusIcon />Create New Webhook</Button>

            <table class="m-auto w-full table-auto">
              <thead>
                <tr>
                  <th>Webhook ID</th>
                  <th>Type</th>
                  <th>URL</th>
                </tr>
              </thead>
              <tbody>
                {#each selectedGame.webhooks ?? [] as webhook}
                  <tr>
                    <td>{webhook.id}</td>
                    <td>{webhook.types.join(", ")}</td>
                    <td>{webhook.url}</td>
                    <td>
                      <Button
                        variant="outline"
                        size="icon"
                        onclick={() => {
                          editWebhookId = webhook.id;
                          editWebhookTypes = webhook.types;
                          editWebhookIsAsset = webhook.isAssetWebhook;
                          editWebhookDialogOpen = true;
                        }}
                      >
                        <PencilLine />
                      </Button>
                      <Button
                        variant="destructive"
                        size="icon"
                        onclick={() => {
                          trpc.internal.admin.game.removeWebhook
                            .mutate({ gameName: selectedGame.name, webhookId: webhook.id })
                            .then(() => {
                              toast.success("Webhook deleted.");
                              fetchGames();
                            })
                            .catch((err) => {
                              console.error(err);
                              toast.error("Failed to delete webhook.", { description: parseErrorMessage(err) });
                            });
                        }}
                      >
                        <TrashIcon />
                      </Button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </Tabs.Content>
        </Tabs.Root>
      {/if}
    </Tabs.Content>
    <Tabs.Content value="bulkactions">
      <div class="m-auto flex w-[480px] flex-col items-center justify-center gap-2 rounded-lg bg-accent p-4">
        <!-- Game Selection -->
        <div class="flex flex-row gap-1">
          <Select.Root type="single" bind:value={baSelectedGameName}>
            <Select.Trigger class="w-[180px]">{baSelectedGame?.displayName ?? `Select a game...`}</Select.Trigger>
            <Select.Content>
              {#each games as game}
                <Select.Item value={game.name}>{game.displayName}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
          <Button
            variant="outline"
            size="icon"
            onclick={() => {
              fetchGames();
              toast.success("Games fetched.");
            }}><RefreshCwIcon /></Button
          >
        </div>
        <!-- Version Selection -->
        <div class="flex flex-col gap-2">
          <div class="flex flex-row gap-1">
            <Select.Root disabled={!baSelectedGameName} type="single" bind:value={baSelectedGameVersionFromId}>
              <Select.Trigger class="w-[200px]">{baSelectedGameVersionFrom?.version ?? `Select source version...`}</Select.Trigger>
              <Select.Content>
                {#each gameVersions[baSelectedGameName] ?? [] as version}
                  <Select.Item value={`${version.id}`}>{version.version}</Select.Item>
                {/each}
              </Select.Content>
            </Select.Root>
            <Select.Root disabled={!baSelectedGameName} type="single" bind:value={baSelectedGameVersionToId}>
              <Select.Trigger class="w-[200px]">{baSelectedGameVersionTo?.version ?? `Select target version...`}</Select.Trigger>
              <Select.Content>
                {#each gameVersions[baSelectedGameName] ?? [] as version}
                  <Select.Item value={`${version.id}`}>{version.version}</Select.Item>
                {/each}
              </Select.Content>
            </Select.Root>
          </div>

          <Button variant="default" onclick={fetchModsEligibleForBulkAction}>Fetch Eligible Mods</Button>

          <Button disabled={!(baSelectedGameName && baSelectedGameVersionFromId && baSelectedGameVersionToId)} variant="destructive" onclick={baEditSelectedMods}>
            Mark as Supporting {baSelectedGameVersionTo?.version}
          </Button>

          <div class="grid grid-cols-2 gap-2">
            <Button
              disabled={baSelectedVersionIds.length === modsEligibleForBulkAction.length || modsEligibleForBulkAction.length === 0}
              onclick={() => {
                baSelectedVersionIds = modsEligibleForBulkAction.map((mod) => mod.version.id);
              }}>Select All</Button
            >
            <Button
              disabled={baSelectedVersionIds.length === 0}
              onclick={() => {
                baSelectedVersionIds = [];
              }}>Clear Selection</Button
            >
          </div>
        </div>
      </div>
      <div class="mt-4 flex flex-row flex-wrap items-center-safe justify-center-safe gap-4">
        {#each modsEligibleForBulkAction as mod}
          <ModCard
            project={mod.project}
            version={mod.version}
            gameDisplayName={baSelectedGame?.displayName}
            class={baSelectedVersionIds.includes(mod.version.id) ? "border-2 border-green-500" : "border"}
            onclick={() => {
              if (baSelectedVersionIds.includes(mod.version.id)) {
                baSelectedVersionIds = baSelectedVersionIds.filter((id) => id !== mod.version.id);
              } else {
                baSelectedVersionIds = [...baSelectedVersionIds, mod.version.id];
              }
            }}
          />
        {/each}
      </div>
    </Tabs.Content>
    <Tabs.Content value="approval">
      <div class="m-auto flex w-[480px] flex-col items-center justify-center gap-2 rounded-lg bg-accent p-4">
        <!-- Game Selection -->
        <div class="flex flex-row gap-1">
          <Select.Root type="single" bind:value={aqSelectedGameName}>
            <Select.Trigger class="w-[180px]">{aqSelectedGame?.displayName ?? `Select a game...`}</Select.Trigger>
            <Select.Content>
              {#each games as game}
                <Select.Item value={game.name}>{game.displayName}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
          <Button
            variant="outline"
            size="icon"
            onclick={() => {
              fetchGames();
              toast.success("Games fetched.");
            }}><RefreshCwIcon /></Button
          >
        </div>
        <Button disabled={!aqSelectedGameName} variant="default" onclick={fetchApprovalQueue}>Fetch Approval Queue</Button>
        <Select.Root type="single" bind:value={aqSelectedGameVersionString}>
          <Select.Trigger class="w-[180px]">{aqSelectedGameVersionString ?? `Select a version...`}</Select.Trigger>
          <Select.Content>
            <Select.Item value="All Versions">All Versions</Select.Item>
            {#each Array.from(new Set([...aqModsInApprovalQueue.map((mod) => mod.version.supportedGameVersions.map((v) => v.version)).flat()])).sort((a, b) => new SemVer(b).compare(a)) as version}
              <Select.Item value={version}>{version}</Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>
      </div>
      <div class="mt-4 flex flex-row flex-wrap items-center-safe justify-center-safe gap-4">
        {#each aqSelectedGameVersionString === "All Versions" ? aqModsInApprovalQueue : aqModsInApprovalQueue.filter((mod) => mod.version.supportedGameVersions.some((v) => v.version === aqSelectedGameVersionString)) as mod}
          <ModCompactCard
            project={mod.project}
            version={mod.version}
            showNonAuthorWarning
            showApprovalDialog={() => approvalDialog?.showDialog(mod.version.id, mod.project.name, `version`, mod.version.status)}
            showCodeDialog={() => {
              fetch(getVersionDecompUrl(mod.version))
                .then((res) => res.text())
                .then((code) => {
                  codeDialog?.showDialog(code, `cs`, true, getVersionDecompUrl(mod.version), mod.version.id);
                })
                .catch((err) => {
                  console.error(err);
                  toast.error("Failed to fetch decompiled code.");
                });
            }}
            showManifestDialog={() => {
              fetch(getVersionManifestUrl(mod.version))
                .then((res) => res.text())
                .then((manifest) => {
                  codeDialog?.showDialog(manifest, `json`, true, getVersionManifestUrl(mod.version));
                })
                .catch((err) => {
                  console.error(err);
                  toast.error("Failed to fetch manifest.");
                });
            }}
            showFileDialog={() => {
              codeDialog?.showDialog(JSON.stringify(mod.version.contentHashes, null, 4), `json`, true);
            }}
          />
        {/each}
      </div>
    </Tabs.Content>
    <Tabs.Content value="unpicked">
      <div class="m-auto flex w-full max-w-md flex-col items-center rounded-lg bg-accent p-4">
        <p>Select a tab above.</p>
      </div>
    </Tabs.Content>
  </Tabs.Root>
</div>

<Dialog bind:open={createGameDialogOpen}>
  <DialogContent>
    <div class="flex flex-col items-center justify-center rounded-lg">
      <p class="p-2 text-2xl">Create New Game</p>
      <Input placeholder="Game Name" class="mb-2 w-full" bind:value={newGameName} />
      <Input placeholder="Display Name" class="mb-2 w-full" bind:value={newGameDisplayName} />
      <Button
        class="w-full"
        onclick={async () => {
          if (!newGameName || !newGameDisplayName || newGameName.trim() === "" || newGameDisplayName.trim() === "") {
            toast.error("Please fill in all fields.");
            return;
          }
          return await trpc.internal.admin.game.createGame
            .mutate({
              gameName: newGameName,
              displayName: newGameDisplayName
            })
            .then((game) => {
              toast.success("Game created.");
              newGameName = "";
              newGameDisplayName = "";
              createGameDialogOpen = false;
              return game;
            })
            .catch((err) => {
              console.error(err);
              toast.error("Failed to create game.");
            });
        }}>Create Game</Button
      >
    </div>
  </DialogContent>
</Dialog>

<Dialog bind:open={createVersionDialogOpen}>
  <DialogContent>
    <div class="flex flex-col items-center justify-center rounded-lg">
      <p class="p-2 text-2xl">Create New Version for {selectedGame?.displayName}</p>
      <Input placeholder="Version String" class="mb-2 w-full" bind:value={createVersionVersion} />
      <Button
        class="w-full"
        onclick={() => {
          if (!createVersionVersion || createVersionVersion.trim() === "") {
            toast.error("Please enter a version string.");
            return;
          }
          trpc.internal.admin.game.createGameVersion
            .mutate({ gameName: selectedGame?.name ?? "", version: createVersionVersion })
            .then(() => {
              toast.success("Version created.");
              createVersionVersion = "";
              createVersionDialogOpen = false;
              fetchGames();
            })
            .catch((err) => {
              console.error(err);
              toast.error("Failed to create version.");
            });
        }}>Create Version</Button
      >
    </div>
  </DialogContent>
</Dialog>

<Dialog bind:open={createWebhookDialogOpen}>
  <DialogContent>
    <div class="flex flex-col items-center justify-center rounded-lg">
      <p class="p-2 text-2xl">Create New Webhook for {selectedGame?.displayName}</p>
      <Input placeholder="Webhook URL" class="mb-2 w-full" bind:value={newWebhookUrl} />
      <Select.Root type="multiple" bind:value={newWebhookTypes}>
        <Label class="mb-2">Log Types</Label>
        <Select.Trigger class="h-fit! w-full text-wrap wrap-anywhere whitespace-normal">{newWebhookTypes.length > 0 ? newWebhookTypes.join(", ") : "Select log types..."}</Select.Trigger>
        <Select.Content>
          {#each Object.values(WebhookLogType) as item}
            <Select.Item value={item}>{item}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
      <div class="mt-2 flex flex-row items-center gap-2">
        <Checkbox bind:checked={newWebhookIsAsset} id="isAsset" />
        <Label for="isAsset">Is Asset Webhook</Label>
      </div>
      <Button
        class="mt-4 w-full"
        onclick={() => {
          if (!newWebhookUrl || newWebhookUrl.trim() === "") {
            toast.error("Please enter a webhook URL.");
            return;
          }
          if (newWebhookTypes.length === 0) {
            toast.error("Please select at least one log type.");
            return;
          }
          trpc.internal.admin.game.addWebhook
            .mutate({ gameName: selectedGame?.name ?? "", url: newWebhookUrl, types: newWebhookTypes, isAssetWebhook: newWebhookIsAsset })
            .then(() => {
              toast.success("Webhook created.");
              newWebhookUrl = "";
              newWebhookTypes = [];
              newWebhookIsAsset = false;
              createWebhookDialogOpen = false;
              fetchGames();
            })
            .catch((err) => {
              console.error(err);
              toast.error("Failed to create webhook.", { description: parseErrorMessage(err) });
            });
        }}>Create Webhook</Button
      >
    </div>
  </DialogContent>
</Dialog>

<Dialog bind:open={editWebhookDialogOpen}>
  <DialogContent>
    <div class="flex flex-col items-center justify-center rounded-lg">
      <p class="p-2 text-2xl">Edit Webhook ID {editWebhookId} for {selectedGame?.displayName}</p>
      <Select.Root type="multiple" bind:value={editWebhookTypes}>
        <Select.Trigger class="h-fit! w-full text-wrap wrap-anywhere whitespace-normal">{editWebhookTypes.length > 0 ? editWebhookTypes.join(", ") : "Select log types..."}</Select.Trigger>
        <Select.Content>
          {#each Object.values(WebhookLogType) as type}
            <Select.Item value={type}>{type}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
      <div class="mt-2 flex flex-row items-center gap-2">
        <Checkbox bind:checked={editWebhookIsAsset} id="editIsAsset" />
        <Label for="editIsAsset">Is Asset Webhook</Label>
      </div>
      <Button
        class="mt-4 w-full"
        onclick={() => {
          // if (!editWebhookUrl || editWebhookUrl.trim() === "") {
          //   toast.error("Please enter a webhook URL.");
          //   return;
          // }
          if (editWebhookTypes.length === 0) {
            toast.error("Please select at least one log type.");
            return;
          }
          if (!selectedGame?.name) return;
          trpc.internal.admin.game.editWebhook
            .mutate({ gameName: selectedGame.name, webhookId: editWebhookId, types: editWebhookTypes, isAssetWebhook: editWebhookIsAsset })
            .then(() => {
              toast.success("Webhook updated.");
              editWebhookTypes = [];
              editWebhookIsAsset = false;
              editWebhookDialogOpen = false;
              fetchGames();
            })
            .catch((err) => {
              console.error(err);
              toast.error("Failed to update webhook.", { description: parseErrorMessage(err) });
            });
        }}>Edit Webhook</Button
      >
    </div>
  </DialogContent>
</Dialog>

<Dialog bind:open={setGroupNameDialogOpen}>
  <DialogContent>
    <div class="flex flex-col items-center justify-center rounded-lg">
      <p class="p-2 text-2xl">Set Group Name for {selectedGame?.displayName}</p>
      <Input placeholder="Group Name" class="mb-2 w-full" bind:value={setGroupNameValue} />
      <Button
        class="w-full"
        onclick={() => {
          if (!setGroupNameValue || setGroupNameValue.trim() === "") {
            toast.error("Please enter a group name.");
            return;
          }
          trpc.internal.admin.game.setGroupName
            .mutate({ id: setGroupNameVersionId, groupName: setGroupNameValue.trim() == "" ? null : setGroupNameValue.trim() })
            .then(() => {
              toast.success("Group name set.");
              setGroupNameValue = "";
              setGroupNameDialogOpen = false;
              setGroupNameVersionId = -1;
              fetchGames();
            })
            .catch((err) => {
              console.error(err);
              toast.error("Failed to set group name.", { description: parseErrorMessage(err) });
            });
        }}>Set Group Name</Button
      >
    </div>
  </DialogContent>
</Dialog>

<ApprovalDialog bind:this={approvalDialog} />
<CodeDialog bind:this={codeDialog} />
<RolesEditorDialog bind:this={userRoleEditDialog} />

<style>
  table {
    width: 80%;
    border-radius: 0.5rem;
  }

  tr,
  td,
  th {
    padding: 0.5rem;
    text-align: center;
  }

  thead {
    font-weight: bold;
    padding: 0.5rem;
  }

  th {
    background-color: #2c2c2c80;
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
</style>
