<script lang="ts">
  import { toast } from "svelte-sonner";
  import { Dialog, DialogContent } from "#shadcn/components/ui/dialog/index.ts";
  import { Input } from "#shadcn/components/ui/input/index.ts";
  import { Label } from "#shadcn/components/ui/label/index.ts";
  import { HoverCard, HoverCardTrigger, HoverCardContent } from "#shadcn/components/ui/hover-card/index.ts";
  import { InfoIcon } from "@lucide/svelte";
  import { Button } from "#shadcn/components/ui/button/index.ts";
  import type { GameVersionApiV3_full } from "../../../scripts/from_backend/DBExtras";
  import type { TRPCType } from "../../../scripts/utils/api";

  let { 
    trpc, 
    dialogOpen = $bindable(false) 
  } : {
    trpc: TRPCType,
    dialogOpen?: boolean
  } = $props();
  
  let selectedGame = $state<{ name: string, displayName: string } | null>(null);
  let versionId: number | null = $state(null);
  let onSubmit: (() => void) | null = $state(null);

  let versionStr = $state("");
  let groupStr = $state("");
  let steamManifestId = $state("");
  let oculusBinaryId = $state("");
  let promoArtUrl = $state("");
  let announcementUrl = $state("");
  let releaseDate = $state("");

  export function showDialog(val: {
    game: { name: string, displayName: string },
    gameVersions: GameVersionApiV3_full[], 
    versionIdValue: number | null,
    onSubmit: (() => void) | null
  }) {
    const { game, gameVersions, versionIdValue, onSubmit: onSubmitValue } = val;
    selectedGame = game;
    if (versionIdValue !== null) {
      versionId = versionIdValue;
      const version = gameVersions.find((v) => v.id === versionIdValue);
      if (version) {
        versionStr = version.version;
        groupStr = version.groupName ?? "";
        steamManifestId = version.steamManifestId ?? "";
        oculusBinaryId = version.oculusBinaryId ?? "";
        promoArtUrl = version.promoArtUrl ?? "";
        announcementUrl = version.announcementUrl ?? "";
        releaseDate = version.releaseDate ? new Date(version.releaseDate).toISOString().slice(0, 16) : "";
      }
    } else {
      versionId = null;
      versionStr = "";
      groupStr = "";
      steamManifestId = "";
      oculusBinaryId = "";
      promoArtUrl = "";
      announcementUrl = "";
      releaseDate = "";
    }
    onSubmit = onSubmitValue;
    dialogOpen = true;
  }

  function submit() {
    let obj = {
      gameName: selectedGame?.name ?? "",
      version: versionStr,
      groupName: groupStr ?? null,
      steamManifestId: steamManifestId ?? null,
      oculusBinaryId: oculusBinaryId ?? null,
      promoArtUrl: promoArtUrl ?? null,
      announcementUrl: announcementUrl ?? null,
      releaseDate: releaseDate ? (new Date(releaseDate) ?? null) : null
    };

    if (versionId == null) {
      // Handle editing logic here
      trpc.internal.admin.game.createGameVersion
        .mutate(obj)
        .then(() => {
          if (onSubmit !== null) {
            onSubmit();
          }
          dialogOpen = false;
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to create version.");
        });
    } else {
      trpc.internal.admin.game.editGameVersion
        .mutate({ versionId: versionId, ...obj })
        .then(() => {
          if (onSubmit !== null) {
            onSubmit();
          }
          dialogOpen = false;
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to update version.");
        });
    }
  }
</script>

<Dialog bind:open={dialogOpen}>
  <DialogContent class="min-w-xl!">
    <div class="flex flex-col items-center justify-center rounded-lg">
      <p class="p-2 text-2xl">{versionId == null ? `Create New Version for ${selectedGame?.displayName}` : `Edit Version for ${selectedGame?.displayName}`}</p>
      <div class="grid w-full grid-cols-2 gap-2 py-2">
        <Label>Version String</Label>
        <Input placeholder="Version String" class="w-full" bind:value={versionStr} />
        <Label>Group Name</Label>
        <Input placeholder="Group Name" class="w-full" bind:value={groupStr} />
        <Label
          >Steam Manifest ID
          <HoverCard>
            <HoverCardTrigger>
              <InfoIcon class="h-4 w-4 cursor-pointer text-gray-500" />
            </HoverCardTrigger>
            <HoverCardContent class="text-sm text-muted-foreground">
              Enter the Steam Manifest ID for this version. Can be found on <a class="underline" href="https://steamdb.info/depot/620981/manifests/" target="_blank">https://steamdb.info/depot/620981/manifests/</a>
            </HoverCardContent>
          </HoverCard>
        </Label>
        <Input placeholder="Steam Manifest ID" class="w-full" bind:value={steamManifestId} />
        <Label
          >Oculus Binary ID
          <HoverCard>
            <HoverCardTrigger>
              <InfoIcon class="h-4 w-4 cursor-pointer text-gray-500" />
            </HoverCardTrigger>
            <HoverCardContent class="text-sm text-muted-foreground">
              Enter the Oculus Binary ID for this version. Can be found on <a class="underline" href="https://oculusdb.rui2015.me/id/1304877726278670" target="_blank">https://oculusdb.rui2015.me/id/1304877726278670</a>
            </HoverCardContent>
          </HoverCard>
        </Label>
        <Input placeholder="Oculus Binary ID" class="w-full" bind:value={oculusBinaryId} />
        <Label>Promo Art URL</Label>
        <Input placeholder="Promo Art URL" class="w-full" bind:value={promoArtUrl} />
        <Label>Announcement URL</Label>
        <Input placeholder="Announcement URL" class="w-full" bind:value={announcementUrl} />
        <Label>Release Date<span class="text-sm text-muted-foreground">(time is local)</span></Label>
        <Input placeholder="Release Date" type="datetime-local" class=" w-full" bind:value={releaseDate} />
      </div>

      <Button class="w-full" onclick={submit}>
        {versionId == null ? "Create Version" : "Update Version"}
      </Button>
    </div>
  </DialogContent>
</Dialog>
