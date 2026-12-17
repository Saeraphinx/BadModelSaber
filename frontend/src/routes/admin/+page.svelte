<script lang="ts">
  import { AlertType, UserPermissions, WebhookLogType, type GameVersionApiV3_full, type UserApiV3 } from "#lib/scripts/from_backend/DBExtras.js";
  import * as Tabs from "#shadcn/components/ui/tabs/index.js";
  import * as Select from "#shadcn/components/ui/select/index.js";
  import Label from "#shadcn/components/ui/label/label.svelte";
  import Input from "#shadcn/components/ui/input/input.svelte";
  import { Textarea } from "#shadcn/components/ui/textarea/index.js";
  import { Button } from "#shadcn/components/ui/button/index.js";
  import { Checkbox } from "#shadcn/components/ui/checkbox/index.js";
  import { toast } from "svelte-sonner";
  import { RefreshCwIcon, PlusIcon, PencilLine, ClockArrowUpIcon, ClockArrowDownIcon } from "@lucide/svelte";
  import { checkRoles } from "#lib/scripts/utils/checkRoles.js";
  import { onMount, tick, untrack } from "svelte";
  import { getVersionDecompUrl, getVersionManifestUrl, parseErrorMessage, type TRPCRouteOutput } from "#lib/scripts/utils/api.js";
  import ModCompactCard from "#lib/components/mods/ModCompactCard.svelte";
  import ApprovalDialog from "#lib/components/dialogs/ApprovalDialog.svelte";
  import CodeDialog from "#lib/components/dialogs/CodeDialog.svelte";
  import debounce from "debounce";
  import { refreshAll, goto } from "$app/navigation";
  import { page } from "$app/state";
  import { SemVer } from "semver";
  import RolesEditorDialog from "../../lib/components/dialogs/RolesEditorDialog.svelte";
  import ManageGame from "../../lib/components/admin/tabs/ManageGame.svelte";
  import BulkActionsMods from "../../lib/components/admin/tabs/BulkActionMods.svelte";
  import ApprovalQueueMods from "../../lib/components/admin/tabs/ApprovalQueueMods.svelte";

  const { data: _internal } = $props();
  // svelte-ignore state_referenced_locally
  const { user, trpc } = $derived(_internal);
  let currentTab = $state("unpicked");
  let isDev = $state(import.meta.env.DEV);
  // updates every day at 10 UTC
  let timeUntilUpdate = $state(`soon™`);
  let adminStatus: TRPCRouteOutput[`internal`][`status`][`adminStatus`] | undefined = $state();

  onMount(() => {
    const urlParams = new URLSearchParams(location.search);
    const tabParam = urlParams.get("tab");
    if (tabParam) {
      currentTab = tabParam;
    }

    trpc.internal.status.adminStatus
      .query()
      .then((status) => {
        adminStatus = status;
      })
      .catch((err) => {
        console.error(err);
        toast.error("Failed to fetch admin status.", { description: parseErrorMessage(err) });
      });

    // updates at 10am utc
    let updateTime = new Date();
    updateTime.setUTCHours(10, 0, 0, 0);
    if (Date.now() >= updateTime.getTime()) {
      updateTime.setUTCDate(updateTime.getUTCDate() + 1);
    }

    let interval = setInterval(() => {
      let timeLeft = updateTime.getTime() - Date.now();
      // convert to time string for countdown
      let hours = Math.floor(timeLeft / (1000 * 60 * 60)).toString().padStart(2, `0`);
      let minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60)).toString().padStart(2, `0`);
      let seconds = Math.floor((timeLeft % (1000 * 60)) / 1000).toString().padStart(2, `0`);

      timeUntilUpdate = `${hours}:${minutes}:${seconds}`;
    }, 1000);
    return () => clearInterval(interval);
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

  // svelte-ignore non_reactive_update
  let approvalDialog: ApprovalDialog;
  // svelte-ignore non_reactive_update
  let codeDialog: CodeDialog;
  let userRoleEditDialog: RolesEditorDialog;

  // #region Game Management
  let games: Exclude<Awaited<ReturnType<typeof fetchGames>>, never[]> = $state([]);
  let gameVersions: Record<string, GameVersionApiV3_full[]> = $state({});
  let selectedGameName: string = $state("");
  let selectedGame = $derived.by(() => games.find((game) => game.name === selectedGameName));
  let doesCurrentTabInvolveGame = $derived.by(() => currentTab !== "logs" && currentTab !== "manual" && currentTab !== "users" && currentTab !== "unpicked");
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
  <div class="m-auto flex flex-row justify-center gap-8 bg-accent/50 py-2 px-4 rounded-md">
    <div class="m-auto flex min-w-sm flex-col justify-start">
      <p class="flex flex-row items-center text-2xl font-bold gap-2">
        <img src="/modelsaber-logo-web.svg" alt="ModelSaber Logo" class="inline-block h-6 w-6" />
        BMS Admin Panel
      </p>
      <p class="text-sm text-muted-foreground">DB Status: {adminStatus?.dbConnectionOK ?? `Unknown`} [{adminStatus?.nextID ?? `Unknown`}]</p>
      <p class="text-sm text-muted-foreground">Hash: <a target="_blank" href="https://github.com/Saeraphinx/BadModelSaber/commit/{adminStatus?.version}">{adminStatus?.version}</a> [{timeUntilUpdate}]</p>
      <p class="text-sm text-muted-foreground">{adminStatus?.discordTokenUser ? `Signed in as ${adminStatus?.discordTokenUser?.username}#${adminStatus?.discordTokenUser?.discriminator}` : `Not signed in`}</p>
    </div>
    <div class="m-auto flex flex-col justify-center gap-1 text-center">
      <p class="text-sm font-bold">Game Control</p>
      <Select.Root type="single" bind:value={selectedGameName}>
        <Select.Trigger class="w-[180px]" disabled={!doesCurrentTabInvolveGame}>{selectedGame?.displayName ?? `Select a game...`}</Select.Trigger>
        <Select.Content>
          {#each games as game}
            <Select.Item value={game.name}>{game.displayName}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
      <Button variant="outline" disabled={!doesCurrentTabInvolveGame}>Refresh Games</Button>
    </div>
  </div>
  <Tabs.Root bind:value={currentTab}>
    <Tabs.List class="m-auto" variant="line">
      {#if checkRoles(user, [UserPermissions.Administrative_Tasks])}
        <Tabs.Trigger value="logs">Logs</Tabs.Trigger>
        <Tabs.Trigger value="manual">Manual Operations</Tabs.Trigger>
      {/if}
      {#if checkRoles(user, [UserPermissions.Users_EditAll, UserPermissions.Users_Ban, UserPermissions.Users_EditAllRoles])}
        <Tabs.Trigger value="users">Users</Tabs.Trigger>
      {/if}
      {#if checkRoles(user, [UserPermissions.Game_Create, UserPermissions.Game_Edit, UserPermissions.Game_EditVersions, UserPermissions.Game_ViewExtras], `any`)}
        <Tabs.Trigger value="games">Games</Tabs.Trigger>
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
      <ManageGame {trpc} {user} bind:games bind:gameVersions bind:selectedGameName refreshGames={fetchGames} />
    </Tabs.Content>
    <Tabs.Content value="bulkactions">
      <BulkActionsMods {trpc} {user} bind:games bind:gameVersions bind:selectedGameName refreshGames={fetchGames} />
    </Tabs.Content>
    <Tabs.Content value="approval">
      <ApprovalQueueMods {trpc} {user} bind:games bind:gameVersions bind:selectedGameName refreshGames={fetchGames} {codeDialog} {approvalDialog} />
    </Tabs.Content>
    <Tabs.Content value="unpicked">
      <div class="m-auto flex w-full max-w-md flex-col items-center rounded-lg bg-accent p-4">
        <p>Select a tab above.</p>
      </div>
    </Tabs.Content>
  </Tabs.Root>
</div>

<ApprovalDialog bind:this={approvalDialog} />
<CodeDialog bind:this={codeDialog} />
<RolesEditorDialog bind:this={userRoleEditDialog} />
