<script lang="ts">
  import * as Select from "#shadcn/components/ui/select/index.js";
  import { Button } from "#shadcn/components/ui/button/index.js";


  import { parseErrorMessage, type TRPCRouteOutput, type TRPCType } from "../../../scripts/utils/api";
  import { UserPermissions, WebhookLogType, type GameVersionApiV3_full } from "#lib/scripts/from_backend/DBExtras.ts";
  import type { PageData } from "../../../../routes/admin/$types";
  import { checkRoles } from "../../../scripts/utils/checkRoles";
  import { Checkbox } from "../../../shadcn/components/ui/checkbox";
  import EditGameVersionDialog from "../misc/EditGameVersionDialog.svelte";
  import { toast } from "svelte-sonner";
  import ModCard from "../../mods/ModCard.svelte";

  let {
    trpc,
    user,
    games = $bindable([]),
    gameVersions = $bindable({}),
    selectedGameName = $bindable(undefined),
    refreshGames = () => {}
  }: {
    readonly trpc: TRPCType;
    readonly user: PageData[`user`];
    games: TRPCRouteOutput[`v3`][`games`][`getGames`];
    gameVersions: Record<string, GameVersionApiV3_full[]>;
    selectedGameName: string | undefined;
    refreshGames: () => void;
  } = $props();

  let selectedGame = $derived.by(() => games.find((game) => game.name === selectedGameName));
  let sGameVersions = $derived.by(() => gameVersions[selectedGameName ?? ""] ?? []);

  let fromGVID = $state(undefined);
  let fromGV = $derived.by(() => sGameVersions.find((v) => v.id === fromGVID));
  let toGVID = $state(undefined);
  let toGV = $derived.by(() => sGameVersions.find((v) => v.id === toGVID));

  let modsEligibleForBulkAction: Awaited<ReturnType<typeof fetchModsEligibleForBulkAction>> = $state([]);
  let selectedVersionIds: number[] = $state([]);

  async function fetchModsEligibleForBulkAction() {
    return await trpc.v3.mods.getMods
      .query({
        gameName: selectedGameName ?? "",
        gameVersion: fromGV?.version ?? "",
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
    if (!toGV) {
      toast.error("Please select a target game version.");
      return;
    }
    if (selectedVersionIds.length === 0) {
      toast.error("Please select at least one mod to apply the bulk change.");
      return;
    }
    let confirmString = `Are you sure you want to apply this bulk change to ${selectedVersionIds.length} mods?\n\n${selectedVersionIds
      .map((modId) => {
        let mod = modsEligibleForBulkAction.find((mod) => mod.version.id === modId);
        return `${mod?.project?.name} ${mod?.version?.semver} | Add ${toGV?.version} to array of ${mod?.version?.supportedGameVersions.length} other GVs.`;
      })
      .join("\n")}`;
    if (!confirm(confirmString)) {
      return;
    }
    let promises = [];
    for (const modId of selectedVersionIds) {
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
              supportedGameVersionIds: [...gameVersionIds, toGV?.id]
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
</script>

<div class="m-auto flex w-[480px] flex-col items-center justify-center gap-2 rounded-lg bg-accent p-4">
  <!-- Version Selection -->
  <div class="flex flex-col gap-2">
    <div class="flex flex-row gap-1">
      <Select.Root disabled={!selectedGame} type="single" bind:value={fromGVID}>
        <Select.Trigger class="w-[200px]">{fromGV?.version ?? `Select source version...`}</Select.Trigger>
        <Select.Content>
          {#each sGameVersions ?? [] as version}
            <Select.Item value={`${version.id}`}>{version.version}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
      <Select.Root disabled={!selectedGame} type="single" bind:value={toGVID}>
        <Select.Trigger class="w-[200px]">{toGV?.version ?? `Select target version...`}</Select.Trigger>
        <Select.Content>
          {#each sGameVersions ?? [] as version}
            <Select.Item value={`${version.id}`}>{version.version}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
    </div>

    <Button variant="default" onclick={fetchModsEligibleForBulkAction}>Fetch Eligible Mods</Button>

    <Button disabled={!(selectedGame && fromGVID && toGVID)} variant="destructive" onclick={baEditSelectedMods}>
      Mark as Supporting {toGV?.version}
    </Button>

    <div class="grid grid-cols-2 gap-2">
      <Button
        disabled={selectedVersionIds.length === modsEligibleForBulkAction.length || modsEligibleForBulkAction.length === 0}
        onclick={() => {
          selectedVersionIds = modsEligibleForBulkAction.map((mod) => mod.version.id);
        }}>Select All</Button
      >
      <Button
        disabled={selectedVersionIds.length === 0}
        onclick={() => {
          selectedVersionIds = [];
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
      gameDisplayName={selectedGame?.displayName}
      class={selectedVersionIds.includes(mod.version.id) ? "border-2 border-green-500" : "border"}
      onclick={() => {
        if (selectedVersionIds.includes(mod.version.id)) {
          selectedVersionIds = selectedVersionIds.filter((id) => id !== mod.version.id);
        } else {
          selectedVersionIds = [...selectedVersionIds, mod.version.id];
        }
      }}
    />
  {/each}
</div>