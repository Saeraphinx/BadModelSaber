<script lang="ts">
  import ApprovalDialog from "#lib/components/dialogs/ApprovalDialog.svelte";
  import AssetCard from "#lib/components/assets/AssetCard.svelte";
  import SponsorButton from "#lib/components/users/SponsorButton.svelte";
  import UserCard from "#lib/components/users/UserCard.svelte";
  import Separator from "#shadcn/components/ui/separator/separator.svelte";
  import Markdown from "#lib/components/generic/Markdown.svelte";
  import { toast } from "svelte-sonner";
  import { handleTrpcErrorWithToast, handleTrpcSuccessWithToast, parseErrorMessage } from "#lib/scripts/utils/api.js";
  import { navigating } from "$app/state";
  import { browser } from "$app/env";
  import { PlatformType, UserPermissions, type UserApiV3 } from "#lib/scripts/from_backend/DBExtras.js";
  import { checkRoles } from "#lib/scripts/utils/checkRoles.js";
  import { Button } from "#lib/shadcn/components/ui/button/index.js";
  import ModCard from "#lib/components/mods/ModCard.svelte";
  import * as Tabs from "#lib/shadcn/components/ui/tabs/index.js";
  import { Input } from "#lib/shadcn/components/ui/input/index.ts";
  import { Textarea } from "#lib/shadcn/components/ui/textarea/index.ts";
  import { Label } from "#lib/shadcn/components/ui/label/index.ts";
  import Checkbox from "../../../lib/shadcn/components/ui/checkbox/checkbox.svelte";
  import RolesEditorDialog from "../../../lib/components/dialogs/RolesEditorDialog.svelte";
  import z from "zod/v4";
  import * as Select from "../../../lib/shadcn/components/ui/select";
  import { XIcon, CircleQuestionMarkIcon } from "@lucide/svelte";
  import { m } from "#lib/paraglide/messages.js";
  import Spinner from "../../../lib/shadcn/components/ui/spinner/spinner.svelte";
  import { HoverCard, HoverCardContent, HoverCardTrigger } from "../../../lib/shadcn/components/ui/hover-card/index.js";

  const { data: _internal } = $props();
  const { pageData, trpc, user, fetch } = $derived(_internal);
  const pdUser = $derived(pageData.user);
  const assets = $derived(pageData.assets);
  const mods = $derived(pageData.mods);
  let bio = $derived.by(() => {
    let bio = pdUser.bio || "";
    if (pdUser.permissions.sitewide.includes(UserPermissions.C_System)) {
      bio =
        pdUser.bio +
        `\n\n---\nThis user account is used for system operations and is not meant to be used by anyone.\n\nBadModelSaber is developed by [Saeraphinx](https://saeraphinx.dev) and the [Beat Saber Modding Group](https://bsmg.wiki). If you need to contact us, you can find links to our support channels on our Wiki: https://bsmg.wiki/contact-us`;
    }
    return bio;
  });
  let dialog = $state<ApprovalDialog>();
  // svelte-ignore state_referenced_locally
  let tabsValue = $state(mods.length > 0 ? "mods" : "assets");

  // #region Edit User
  let isEditing = $state(false);
  let editDisplayName = $state(``);
  let editBio = $state(``);
  let editHideDiscordId = $state(false);
  let editHideGithubId = $state(false);
  let editAllowDiscordSignin = $state(false);
  let editAllowGithubSignin = $state(false);
  let editAllowGithubPatSignin = $state(false);
 
  let editUserPlatforms: UserApiV3["userPlatforms"] = $state([]);
  let allowEditing = $derived.by(() => {
    if (!user) return false;
    return checkRoles(user, {
      hasOneOf: pdUser.id == user.id ? [UserPermissions.Users_EditAll, UserPermissions.Users_EditSelf] : [UserPermissions.Users_EditAll]
    });
  });
  let allowEditingConfidentials = $derived.by(() => {
    if (!user) return false;
    if (pdUser.permissions.sitewide.includes(UserPermissions.C_System)) return false;
    if (pdUser.id === user.id) return true;
    return false;
  });
  function onEditSubmit() {
    let editData: {
      id: number;
      displayName: string;
      bio: string;
      hideDiscordId?: boolean;
      hideGithubId?: boolean;
      allowDiscordSignin?: boolean;
      allowGithubSignin?: boolean;
      allowGithubPatSignin?: boolean;
      userPlatforms: { platform: PlatformType; username: string }[];
    } = {
      id: pdUser.id,
      displayName: editDisplayName,
      bio: editBio,
      userPlatforms: editUserPlatforms as { platform: PlatformType; username: string }[]
    };

    if (allowEditingConfidentials) {
      editData.hideDiscordId = editHideDiscordId;
      editData.hideGithubId = editHideGithubId;
      editData.allowDiscordSignin = editAllowDiscordSignin;
      editData.allowGithubSignin = editAllowGithubSignin;
      editData.allowGithubPatSignin = editAllowGithubPatSignin;
    }

    trpc.internal.updateThings.user.updateUser
      .mutate(editData)
      .then(
        handleTrpcSuccessWithToast(m[`toasts.save.success`](), true, () => {
          isEditing = false;
          tabsValue = "mods";
        })
      )
      .catch(handleTrpcErrorWithToast(m[`toasts.save.error`]()));
  }

  $effect(() => {
    if (!navigating) return;
    editBio = pdUser?.bio || "";
    editDisplayName = pdUser?.displayName || "";
    editHideDiscordId = user?.hideDiscordId || false;
    editHideGithubId = user?.hideGithubId || false;
    editUserPlatforms = pdUser?.userPlatforms || [];
    editAllowDiscordSignin = user?.allowDiscordSignin || false;
    editAllowGithubSignin = user?.allowGithubSignin || false;
    editAllowGithubPatSignin = user?.allowGithubPatSignin || false;
  });
  // #endregion

  let showBanButton = $derived.by(() => checkRoles(user, [UserPermissions.Users_Ban]));
  let showEditButton = $derived.by(() => allowEditing && !isEditing);
  let showEditRolesButton = $derived.by(() => checkRoles(user, [UserPermissions.Users_EditAllRoles]));
  let showSomeLinkedButtons = $derived.by(() => (pdUser.userPlatforms?.length ?? 0 > 0) || pdUser.githubId || pdUser.discordId);

  let roleEditorDialog: RolesEditorDialog;
</script>

<div class="mx-4 flex flex-col items-center">
  <div class="flex w-full flex-col gap-4 md:flex-row">
    <UserCard user={pdUser} class="md:min-w-92" />
    <div class="flex w-full flex-row rounded-lg bg-card p-4 not-md:flex-col not-md:items-center">
      <Markdown bind:markdown={bio} class="w-full text-base" />
      <!-- User platforms and edit button section -->
      {#if showSomeLinkedButtons || showEditButton || showBanButton}
        <Separator orientation="vertical" class="mx-4 not-md:my-4" />
        <div class="flex w-64 max-w-64 flex-col">
          <div class="flex flex-row flex-wrap gap-2">
            <!-- Sponsor buttons & user linked ids section -->
            {#if pdUser.githubId && browser}
              {#await fetch(`https://api.github.com/user/${pdUser.githubId}`).then((res) => res.json()) then githubUser}
                <SponsorButton class="w-full" type="profile_github" username={githubUser.login} />
              {/await}
            {/if}
            {#if pdUser.discordId}
              <SponsorButton class="w-full" type="profile_discord" username={pdUser.discordId} />
            {/if}
            {#if pdUser.permissions.sitewide.includes(UserPermissions.C_System)}
              <SponsorButton class="w-full" type="profile_discord_guild" username="beatsabermods" />
              <SponsorButton class="w-full" type="profile_github" username="bsmg" />
            {/if}
            {#each pdUser.userPlatforms as sponsorUrl}
              <SponsorButton class="w-full" type={sponsorUrl.platform} username={sponsorUrl.username} />
            {/each}
            {#if (showSomeLinkedButtons || pdUser.githubId || pdUser.discordId) && (showEditButton || showBanButton || showEditRolesButton)}
              <Separator orientation="horizontal" />
            {/if}
            <!-- Edit button section -->
            {#if allowEditing && !isEditing}
              <Button
                variant="outline"
                class="w-full"
                onclick={() => {
                  isEditing = true;
                  tabsValue = "edit";
                }}
              >
                {m[`dialogs.edit`]()}
              </Button>
            {/if}
            {#if isEditing}
              <Button
                variant="outline"
                class="w-full"
                onclick={() => {
                  isEditing = false;
                  tabsValue = "mods";
                }}
              >
                {m[`dialogs.cancel`]()}
              </Button>
            {/if}
            <!-- Ban button section -->
            {#if !isEditing && showBanButton}
              {#if pdUser.permissions.sitewide.includes(UserPermissions.C_Banned)}
                <Button
                  variant="outline"
                  class="w-full"
                  onclick={() => {
                    if (confirm("Are you sure you want to unban this user?")) {
                      trpc.internal.admin.user.banUser
                        .mutate({ userId: pdUser.id, ban: false })
                        .then(() => {
                          toast.success("User unbanned.");
                        })
                        .catch(handleTrpcErrorWithToast());
                    }
                  }}
                >
                  Unban
                </Button>
              {:else}
                <Button
                  variant="destructive"
                  class="w-full"
                  onclick={() => {
                    if (confirm("Are you sure you want to ban this user?")) {
                      trpc.internal.admin.user.banUser
                        .mutate({ userId: pdUser.id, ban: true })
                        .then(() => {
                          toast.success("User banned.");
                        })
                        .catch(handleTrpcErrorWithToast());
                    }
                  }}
                >
                  Ban
                </Button>
              {/if}
            {/if}
            {#if !isEditing && showEditRolesButton}
              <Button
                variant="outline"
                class="w-full"
                onclick={() => {
                  roleEditorDialog.showDialog(pdUser);
                }}
              >
                Edit Roles
              </Button>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  </div>
  <Separator class="my-4 w-full" />
  <Tabs.Root bind:value={tabsValue} class="w-full">
    <Tabs.List variant="line" class="m-auto items-center justify-center">
      {#if !isEditing}
        <Tabs.Trigger value="mods">{m[`common.mods`]()}</Tabs.Trigger>
        <Tabs.Trigger value="assets">{m[`common.assets`]()}</Tabs.Trigger>
      {/if}
      {#if isEditing}
        <Tabs.Trigger value="edit">{m[`dialogs.edit`]()}</Tabs.Trigger>
      {/if}
    </Tabs.List>
    <Tabs.Content value="mods" class="m-auto mt-4 flex w-full flex-row flex-wrap justify-center gap-8">
      {#each mods as mod}
        <ModCard project={mod} />
      {:else}
        <p class="text-base text-muted-foreground">{m[`mods.noModsFound`]()}</p>
      {/each}
    </Tabs.Content>
    <Tabs.Content value="assets" class="m-auto mt-4 flex w-full flex-row flex-wrap justify-evenly gap-8">
      {#each assets as asset}
        <AssetCard {asset} size="large" approvalDialog={dialog} />
      {:else}
        <p class="text-base text-muted-foreground">{m[`assets.noAssetsFound`]({ name: pdUser.displayName })}</p>
      {/each}
    </Tabs.Content>
    <Tabs.Content value="edit" class="m-auto mt-4 flex w-full flex-col items-center gap-4">
      <div class="flex w-full max-w-md flex-col justify-center gap-4 rounded-lg bg-card p-4">
        <div class="w-full max-w-lg">
          <Label class="p-1 pb-2" for="displayName">{m[`users.displayName`]()}</Label>
          <Input placeholder={m[`users.displayName`]()} bind:value={editDisplayName} class="w-full" />
        </div>
        <div class="w-full max-w-lg">
          <Label class="p-1 pb-2" for="bio">{m[`users.bio`]()}</Label>
          <Textarea placeholder={m[`users.bio`]()} bind:value={editBio} class="w-full" />
        </div>
        <!-- UserPlatforms Linking -->
        <div class="w-full max-w-lg">
          <div class="flex flex-row items-center justify-between pb-2">
            <p class="ml-1 text-sm font-semibold">{m[`users.donationLinks`]()}</p>

            <Button
              size="sm"
              variant="outline"
              class="h-6"
              onclick={() => {
                editUserPlatforms = [...(editUserPlatforms ?? []), { platform: PlatformType.GitHub, username: "" }];
              }}>{m[`dialogs.add`]()}</Button
            >
          </div>
          <div class="flex flex-col gap-2">
            {#each editUserPlatforms as eUP}
              <div class="grid grid-cols-[1.5fr_2fr_0.3fr] gap-2">
                <Select.Root type="single" bind:value={eUP.platform}>
                  <Select.Trigger class="w-full">
                    {eUP.platform.replace("_", " ")}
                  </Select.Trigger>
                  <Select.Content class="w-full">
                    {#each Object.values(PlatformType) as platform}
                      <Select.Item placeholder="Username" value={platform}>{platform.replace("_", " ")}</Select.Item>
                    {/each}
                  </Select.Content>
                </Select.Root>
                <Input
                  placeholder={m[`users.username`]()}
                  bind:value={eUP.username}
                  aria-invalid={!z
                    .string()
                    .regex(/^[a-zA-Z0-9_-]{3,16}$/)
                    .safeParse(eUP.username).success}
                  class="w-full"
                />
                <Button
                  variant="destructive"
                  size="icon"
                  onclick={() => {
                    editUserPlatforms = editUserPlatforms ? editUserPlatforms.filter((up) => up !== eUP) : [];
                  }}><XIcon /></Button
                >
              </div>
            {/each}
          </div>
        </div>
        {#if allowEditingConfidentials}
          <div class="flex-row-center gap-4">
            <div class="flex-row-center gap-2">
              <Checkbox bind:checked={editHideDiscordId} />
              <Label for="hideDiscordId">{m[`users.hideDiscordId`]()}</Label>
            </div>
            <div class="flex-row-center gap-2">
              <Checkbox bind:checked={editHideGithubId} />
              <Label for="hideGithubId">{m[`users.hideGithubId`]()}</Label>
            </div>
          </div>
          <div class="flex-row-center gap-4">
            <div class="flex-row-center gap-2">
              <Checkbox bind:checked={editAllowDiscordSignin} disabled={user?.discordId === null || !editAllowGithubSignin} />
              <Label for="allowDiscordSignin">{m[`users.allowDiscordSignin`]()}</Label>
            </div>
            <div class="flex-row-center gap-2">
              <Checkbox bind:checked={editAllowGithubSignin} disabled={user?.githubId === null || !editAllowDiscordSignin} />
              <Label for="allowGithubSignin">{m[`users.allowGithubSignin`]()}</Label>
            </div>
          </div>
          <div class="flex-row-center gap-4">
            <div class="flex-row-center gap-2">
              <Checkbox bind:checked={editAllowGithubPatSignin} disabled={user?.githubId === null} />
              <Label for="allowGithubPatSignin">
                {m[`users.allowGithubPatSignin`]()}
                <HoverCard>
                  <HoverCardTrigger>
                    <CircleQuestionMarkIcon class="w-4 h-4" />
                  </HoverCardTrigger>
                  <HoverCardContent>
                    <p>{m[`users.allowGithubPatSigninDescription`]()}</p>
                  </HoverCardContent>
                </HoverCard>
              </Label>
            </div>
          </div>
        {/if}
        <Button onclick={onEditSubmit}>{m[`dialogs.saveChanges`]()}</Button>
      </div>
      {#if allowEditingConfidentials}
        <div class="flex w-full max-w-md flex-col justify-center gap-2 rounded-lg bg-card p-4">
          <Label for="linkAccounts">{m[`users.linkAccounts`]()}</Label>
          <div class="grid grid-cols-2 gap-4">
            <Button
              variant="outline"
              disabled={user?.githubId !== null}
              onclick={() => {
                trpc.internal.auth.github.link.init
                  .query()
                  .then(({ url }) => {
                    window.open(url, "_blank");
                  })
                  .catch(handleTrpcErrorWithToast());
              }}>{m[`users.linkToGithub`]()}</Button
            >
            <Button
              variant="outline"
              disabled={user?.discordId !== null}
              onclick={() => {
                trpc.internal.auth.discord.link.init
                  .query()
                  .then(({ url }) => {
                    window.open(url, "_blank");
                  })
                  .catch(handleTrpcErrorWithToast());
              }}>{m[`users.linkToDiscord`]()}</Button
            >
          </div>
          <!-- <Label for="apiKeys">{m[`users.apiKeys`]()}</Label>
          <div class="mt-4 flex-col-center gap-4">
            {#await browser ? trpc.internal.auth.listApiKeys.query() : new Promise<never>(() => {})}
              <Spinner />
            {:then apiKeys}
              {#each apiKeys as apiKey}
                {let showKey = true}
                {#if showKey}
                  <div class="flex-row-center gap-2">
                    <span>{apiKey.name}</span>
                    <Button
                      variant="destructive"
                      onclick={() => {
                        trpc.internal.auth.revokeApiKey
                          .mutate({
                            name: apiKey.name
                          })
                          .then(
                            handleTrpcSuccessWithToast(m[`toasts.save.success`](), false, () => {
                              showKey = false;
                            })
                          )
                          .catch(handleTrpcErrorWithToast());
                      }}>{m[`users.revoke`]()}</Button
                    >
                  </div>
                {/if}
              {/each}
              <Button
                variant="outline"
                onclick={() => {
                  trpc.internal.auth.generateApiKey
                    .mutate({ name: `New API Key` })
                    .then((key) => {
                      toast.success(m[`users.yourNewApiHasBeenGenerated`](), {
                        description: key.key,
                        descriptionClass: "font-mono bg-black/50 p-1 px-2 rounded-md",
                        duration: 1000 * 60 * 60,
                        closeButton: true,
                        action: {
                          label: m[`dialogs.copy`](),
                          onClick: () => {
                            navigator.clipboard.writeText(key.key);
                          }
                        }
                      });
                    })
                    .catch(handleTrpcErrorWithToast());
                }}>{m[`users.generateApiKey`]()}</Button
              >
            {/await}
          </div> -->
        </div>
      {/if}
    </Tabs.Content>
  </Tabs.Root>
</div>

<ApprovalDialog bind:this={dialog} />
<RolesEditorDialog bind:this={roleEditorDialog} />
