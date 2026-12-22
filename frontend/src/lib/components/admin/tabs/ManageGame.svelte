<script lang="ts">
  import * as Select from "#shadcn/components/ui/select/index.js";
  import { Button } from "#shadcn/components/ui/button/index.js";
  import * as Tabs from "#shadcn/components/ui/tabs/index.js";
  import { Input } from "#shadcn/components/ui/input/index.js";
  import { Label } from "#shadcn/components/ui/label/index.js";
  import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "#shadcn/components/ui/dialog/index.js";
  import { RefreshCwIcon, PlusIcon, PencilLine, TrashIcon } from "@lucide/svelte";
  import { toast } from "svelte-sonner";

  import { parseErrorMessage, type TRPCRouteOutput, type TRPCType } from "../../../scripts/utils/api";
  import { UserPermissions, WebhookLogType, type GameVersionApiV3_full } from "#lib/scripts/from_backend/DBExtras.ts";
  import type { PageData } from "../../../../routes/admin/$types";
  import { checkRoles } from "../../../scripts/utils/checkRoles";
  import { Checkbox } from "../../../shadcn/components/ui/checkbox";
  import EditGameVersionDialog from "../misc/EditGameVersionDialog.svelte";
  import { PUBLIC_FILE_URL } from "$app/env/public"
  import { Badge } from "../../../shadcn/components/ui/badge";
  import { Separator } from "../../../shadcn/components/ui/separator";

  let {
    trpc,
    user,
    games = $bindable([]),
    gameVersions = $bindable({}),
    selectedGameName = $bindable(undefined),
    refreshGames = () => {}
  }: {
    trpc: TRPCType;
    user: PageData[`user`];
    games: TRPCRouteOutput[`v3`][`games`][`getGames`];
    gameVersions: Record<string, GameVersionApiV3_full[]>;
    selectedGameName: string | undefined;
    refreshGames: () => void;
  } = $props();

  let selectedGame = $derived.by(() => games.find((game) => game.name === selectedGameName));
  let selectedGameCanVersion = $derived.by(() => checkRoles(user, [UserPermissions.Game_EditVersions], selectedGameName));
  let selectedGameCanEdit = $derived.by(() => checkRoles(user, [UserPermissions.Game_Edit], selectedGameName));

  let editGameVersionDialog: EditGameVersionDialog;

  let createGameDialogOpen = $state(false);
  let createWebhookDialogOpen = $state(false);

  let editWebhookDialogOpen = $state(false);
  let editWebhookId = $state("");
  let editWebhookTypes: WebhookLogType[] = $state([]);
  let editWebhookIsAsset = $state(false);
</script>

<div>
  {#if selectedGame}
    <Tabs.Root value="details">
      <Tabs.List class="m-auto">
        <Tabs.Trigger value="details">Details</Tabs.Trigger>
        {#if selectedGameCanVersion}
          <Tabs.Trigger value="versions">Versions</Tabs.Trigger>
        {/if}
        {#if selectedGameCanEdit}
          <Tabs.Trigger value="webhooks">Webhooks</Tabs.Trigger>
        {/if}
        <!-- <Separator orientation="vertical" class=" h-6! w-1 bg-white/50" /> -->
        {#if checkRoles(user, [UserPermissions.Game_Create])}
          <Button variant="default" style="small" class="h-full p-1" onclick={() => (createGameDialogOpen = true)}>
            <PlusIcon class="h-2" /> Add Game
          </Button>
        {/if}
      </Tabs.List>
      <Tabs.Content value="details">
        <div class="flex-col-center rounded-lg bg-accent p-4">
          <div class="flex-row-center gap-4">
            <img class="h-16 w-16 rounded-lg" src="{PUBLIC_FILE_URL}/{selectedGame.name}_default.png" alt="{selectedGame.displayName} default image">
            <div>
              <div class="flex-row-center gap-2">
                <p class="text-2xl">{selectedGame.displayName}</p>
                {#if selectedGame.isDefault}
                  <Badge variant="outline" class="bg-green-900/20 text-green-500">Default</Badge>
                {/if}
              </div>
              <p class="text-sm text-muted-foreground">ID: {selectedGame.name}</p>
            </div>
          </div>
          <div class="flex-row-center gap-16">
            <div class="flex-col-center gap-1">
              <div>
                <p class="text-xl">Platforms</p>
              </div>
              <div class="flex-row-center flex-wrap gap-1">
                {#each selectedGame.platforms as platform}
                  <Badge variant="outline">{platform}</Badge>
                {/each}
              </div>
            </div>
            <div class="flex-col-center gap-2 max-w-md">
              <div>
                <p class="text-xl">Categories</p>
              </div>
              <div class="flex-row-center flex-wrap gap-1">
                {#each selectedGame.categories as category}
                  <Badge variant="outline">{category}</Badge>
                {/each}
              </div>
            </div>
          </div>
        </div>
        <!-- <div class="flex flex-col items-center rounded-lg bg-accent p-4">
          <p><strong>Name:</strong> {selectedGame.name}</p>
          <p><strong>Display Name:</strong> {selectedGame.displayName}</p>
          <p><strong>Platforms:</strong> {selectedGame.platforms.join(", ")}</p>
          <p><strong>Categories:</strong> {selectedGame.categories.join(", ")}</p>
          <p><strong>Is Default:</strong> {selectedGame.isDefault ? "Yes" : "No"}</p>
        </div> -->
      </Tabs.Content>
      <Tabs.Content value="versions" class="flex flex-col items-center">
        <div class="mb-4 flex flex-row gap-2">
          <Button
            variant="default"
            onclick={() =>
              editGameVersionDialog.showDialog({
                game: selectedGame,
                gameVersions: gameVersions[selectedGame.name] ?? [],
                versionIdValue: null,
                onSubmit: () => refreshGames()
              })}><PlusIcon />Create New Version</Button
          >
        </div>
        <table class="m-auto w-full table-auto">
          <thead>
            <tr>
              <th>Version ID</th>
              <th>Version</th>
              <th>Flags</th>
              <th>Group</th>
              <th>Steam Manifest ID</th>
              <th>Oculus Binary ID</th>
              <th>Promo Art URL</th>
              <th>Release URL</th>
              <th>Release Date</th>
              <th>Created & Updated At</th>
              <th></th>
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
                          refreshGames();
                        })
                        .catch((err) => {
                          console.error(err);
                          toast.error(`Failed to set version ${version.version} as default. ${parseErrorMessage(err)}`);
                        });
                    }}
                  >
                    {version.isDefault ? "Default" : "Not Default"}
                  </Button>
                  <Button
                    variant={!version.isDeprecated ? "default" : "outline"}
                    onclick={() => {
                      trpc.internal.admin.game.setVersionDeprecated
                        .mutate({ gameName: selectedGame.name, versionId: version.id, isDeprecated: !version.isDeprecated })
                        .then(() => {
                          toast.success(`Version ${version.version} deprecated set to ${!version.isDeprecated}.`);
                          refreshGames();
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
                  {version.groupName ?? ""}
                </td>
                <td>
                  {version.steamManifestId ?? ""}
                </td>
                <td>
                  {version.oculusBinaryId ?? ""}
                </td>
                <td>
                  <a class="underline" href={version.promoArtUrl ?? ""} target="_blank">{version.promoArtUrl ? `Link` : ""}</a>
                </td>
                <td>
                  <a class="underline" href={version.announcementUrl ?? ""} target="_blank">{version.announcementUrl ? `Link` : ""}</a>
                </td>
                <td>
                  {version.releaseDate ? `${new Date(version.releaseDate).toLocaleDateString()}` : ""}
                </td>
                <td>
                  {`${new Date(version.createdAt).toLocaleString()}`}<br />
                  {`${new Date(version.updatedAt).toLocaleString()}`}
                </td>
                <td>
                  <Button
                    variant="outline"
                    size="icon"
                    onclick={() => {
                      editGameVersionDialog.showDialog({
                        game: selectedGame,
                        gameVersions: gameVersions[selectedGame.name] ?? [],
                        versionIdValue: version.id,
                        onSubmit: () => refreshGames()
                      });
                    }}
                  >
                    <PencilLine />
                  </Button>
                </td>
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
                          refreshGames();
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
</div>

<Dialog bind:open={createGameDialogOpen}>
  {let newGameName = $state("");}
  {let newGameDisplayName = $state("");}
  <DialogContent>
    <div class="flex-col-center rounded-lg">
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

<Dialog bind:open={createWebhookDialogOpen}>
  {let newWebhookUrl = $state("");}
  {let newWebhookTypes = $state([]);}
  {let newWebhookIsAsset = $state(false);}
  <DialogContent>
    <div class="flex-col-center rounded-lg">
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
              refreshGames();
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
    <div class="flex-col-center rounded-lg">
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
              refreshGames();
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

<EditGameVersionDialog bind:this={editGameVersionDialog} trpc={trpc} />

<style>
  table {
    width: 90%;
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