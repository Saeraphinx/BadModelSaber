<script lang="ts">
  import * as Select from "#shadcn/components/ui/select/index.js"
  import { Button } from "#shadcn/components/ui/button/index.js";
  import { RefreshCwIcon, ClockArrowUpIcon, ClockArrowDownIcon } from "@lucide/svelte";  

  import { getVersionDecompUrl, getVersionManifestUrl, parseErrorMessage, type TRPCRouteOutput, type TRPCType } from "../../../scripts/utils/api";
  import { UserPermissions, WebhookLogType, type GameVersionApiV3_full } from "#lib/scripts/from_backend/DBExtras.ts";
  import type { PageData } from "../../../../routes/admin/$types";
  import { checkRoles } from "../../../scripts/utils/checkRoles";
  import { Checkbox } from "../../../shadcn/components/ui/checkbox";
  import EditGameVersionDialog from "../misc/EditGameVersionDialog.svelte";
  import { toast } from "svelte-sonner";
  import ModCompactCard from "../../mods/ModCompactCard.svelte";
  import type CodeDialog from "../../dialogs/CodeDialog.svelte";
  import type ApprovalDialog from "../../dialogs/ApprovalDialog.svelte";
  import { SemVer } from "semver";

  let {
    trpc,
    user,
    games = $bindable([]),
    gameVersions = $bindable({}),
    selectedGameName = $bindable(undefined),
    refreshGames = () => {},
    codeDialog,
    approvalDialog,
  }: {
    readonly trpc: TRPCType;
    readonly user: PageData[`user`];
    games: TRPCRouteOutput[`v3`][`games`][`getGames`];
    gameVersions: Record<string, GameVersionApiV3_full[]>;
    selectedGameName: string | undefined;
    refreshGames: () => void;
    codeDialog: CodeDialog;
    approvalDialog: ApprovalDialog;
  } = $props();

  let selectedGame = $derived.by(() => games.find((game) => game.name === selectedGameName));
  let sGameVersions = $derived.by(() => gameVersions[selectedGameName ?? ""] ?? []);

  let selectedGVStr = $state("All Versions");
  let selectedGV = $derived.by(() => sGameVersions.find((gv) => gv.version === selectedGVStr));

  let modApprovalQueue: Awaited<ReturnType<typeof fetchApprovalQueue>> = $state([]);
  let sortType = $state(`latest`);
  let filteredModApprovalQueue = $derived.by(() => {
    if (selectedGVStr === "All Versions") return modApprovalQueue;
    return modApprovalQueue.filter((mod) => mod.version.supportedGameVersions.some((v) => v.id === selectedGV?.id)).sort((a, b) => {
      if (sortType === `latest`) {
         return b.version.createdAt.getTime() - a.version.createdAt.getTime()
       } else {
        return a.version.createdAt.getTime() - b.version.createdAt.getTime()
       }
    });
  });
  async function fetchApprovalQueue() {
    if (!selectedGame) {
      toast.error("Please select a game to view its approval queue.");
      return [];
    }
    return await trpc.internal.getThings.approvalQueueVersions
      .query({ gameName: selectedGame.name })
      .then((res) => {
        modApprovalQueue = res;
        return res;
      })
      .catch((err) => {
        console.error(err);
        toast.error("Failed to fetch approval queue.", { description: parseErrorMessage(err) });
        return [];
      });
  }
</script>

<div class="m-auto flex w-[480px] flex-col items-center justify-center gap-2 rounded-lg bg-accent p-4">
  <!-- Game Selection -->
  <div class="flex flex-row gap-1">
    <Select.Root type="single" bind:value={selectedGVStr}>
      <Select.Trigger disabled={!selectedGame || modApprovalQueue.length === 0} class="w-32">{selectedGVStr}</Select.Trigger>
      <Select.Content>
        <Select.Item value="All Versions">All Versions</Select.Item>
        {#each Array.from(new Set([...modApprovalQueue.map((mod) => mod.version.supportedGameVersions.map((v) => v.version)).flat()])).sort((a, b) => new SemVer(b).compare(a)) as version}
          <Select.Item value={version}>{version}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
    <Button
      variant="outline"
      size="icon"
      onclick={() => {
        sortType = sortType === `latest` ? `oldest` : `latest`;
      }}
    >
      {#if sortType === `oldest`}
        <ClockArrowUpIcon />
      {:else}
        <ClockArrowDownIcon />
      {/if}
    </Button>
  </div>
  <Button disabled={!selectedGame} variant="default" onclick={fetchApprovalQueue}>Fetch Approval Queue</Button>
</div>
<div class="mt-4 flex flex-row flex-wrap items-center-safe justify-center-safe gap-4">
  {#each filteredModApprovalQueue as mod}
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
