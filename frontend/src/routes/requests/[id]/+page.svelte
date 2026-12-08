<script lang="ts">
  import AssetCard from "#lib/components/assets/AssetCard.svelte";
  import RequestMessage from "#lib/components/requests/RequestMessage.svelte";
  import { RequestType, UserPermissions, type UserApiV3 } from "#lib/scripts/from_backend/DBExtras.js";
  import { handleTrpcErrorWithToast, handleTrpcSuccessWithToast, parseErrorMessage } from "#lib/scripts/utils/api.js";
  import type { RequestMessage as ReqMessage } from "#lib/scripts/from_backend/DBExtras.js";
  import Textarea from "#shadcn/components/ui/textarea/textarea.svelte";
  import Button from "#shadcn/components/ui/button/button.svelte";
  import { m } from "#lib/paraglide/messages.js";
  import { onMount } from "svelte";
  import Spinner from "#shadcn/components/ui/spinner/spinner.svelte";
  import { toast } from "svelte-sonner";
  import { checkRoles } from "#lib/scripts/utils/checkRoles.js";
  import ModCard from "../../../lib/components/mods/ModCard.svelte";
  import VersionCard from "../../../lib/components/mods/VersionCard.svelte";
  import { getRequestTypeString } from "../../../lib/scripts/utils/stylizer";
  import { refreshAll } from "$app/navigation";

  const { data: _internal } = $props();
  const { trpc, user, pageData } = $derived(_internal);

  let typeInfo: { type: string; nameProp: `username` | `name`; managePerm: UserPermissions } = $derived.by(() => {
    switch (pageData.requestType) {
      case RequestType.User_Report:
        return { type: `user`, nameProp: `username`, managePerm: UserPermissions.Requests_ManageUsers };
      case RequestType.Project_Report:
        return { type: `project`, nameProp: `name`, managePerm: UserPermissions.Requests_ManageMods };
      default:
        return { type: `asset`, nameProp: `name`, managePerm: UserPermissions.Requests_ManageAssets };
    }
  });

  // Message Content
  let users = $state<Map<number, { id: number; displayName: string; avatarUrl: string; useSystemAvatar: boolean; displayRole?: UserPermissions }>>(new Map());
  let messages: (ReqMessage & { initMessage?: boolean })[] = $state([]);
  onMount(() => {
    let initialString = "";
    if (pageData.requestType === RequestType.Asset_Credit) {
      initialString = m[`requests.initialMessageCredit`]({
        name: pageData?.requester?.displayName || "Unknown User",
        assetName: pageData.refrencedThingName ?? "Unknown Asset"
      });
    } else if (pageData.requestType === RequestType.Asset_Link) {
      initialString = m[`requests.initialMessageLink`]({
        name: pageData?.requester?.displayName || "Unknown User",
        assetName: (pageData.refrencedThing && typeInfo.nameProp in pageData.refrencedThing ? pageData.refrencedThing[typeInfo.nameProp as keyof typeof pageData.refrencedThing] : null) ?? "Unknown Asset",
        toLinkAssetName: "Unknown Asset"
      });
    } else {
      initialString = m[`requests.initialMessageReport`]({
        name: pageData.requester?.displayName || "Unknown User",
        assetName: pageData.refrencedThingName
      });
    }
    let initMessage = false;
    if (checkRoles(user, [UserPermissions.Requests_ManageAll, typeInfo.managePerm], pageData.refrencedGameName) || pageData.requestResponseBy === user?.id) {
      if (pageData.accepted === null) {
        initMessage = true;
        initialString += `\n\n${m[`requests.wouldYouLikeToAcceptOrReject`]()}`;
      }
    }

    messages = [
      {
        userId: 5,
        message: initialString,
        timestamp: new Date(pageData.createdAt).toISOString(),
        initMessage
      },
      ...pageData.messages
    ];
  });

  function getRoleToDisplay(roles: { sitewide: UserPermissions[] }): UserPermissions | undefined {
    if (roles.sitewide.includes(UserPermissions.C_System)) {
      return UserPermissions.C_System;
    } else if (roles.sitewide.includes(UserPermissions.C_Admin)) {
      return UserPermissions.C_Admin;
    } else if (roles.sitewide.includes(UserPermissions.C_Moderator)) {
      return UserPermissions.C_Moderator;
    } else {
      return undefined;
    }
  }

  async function populateUsers() {
    let userIds = new Set<number>();
    users.set(5, { id: 5, displayName: m[`users.systemUser`](), avatarUrl: "/system_pfp.svg", useSystemAvatar: true, displayRole: UserPermissions.C_System }); // system user
    pageData.messages.forEach((message) => {
      if (message.userId && !users.has(message.userId) && message.userId !== user.id) {
        userIds.add(message.userId);
      }
    });
    users.set(user.id, { ...user, displayRole: getRoleToDisplay(user.permissions), useSystemAvatar: false });
    if (pageData.refrencedThing && `uploader` in pageData.refrencedThing && !users.has(pageData.refrencedThing.uploader!.id)) {
      users.set(pageData.refrencedThing.uploader!.id, { ...pageData.refrencedThing.uploader!, displayRole: getRoleToDisplay(pageData.refrencedThing.uploader!.permissions), useSystemAvatar: false });
    }
    if (pageData.requesterId && !users.has(pageData.requesterId)) {
      users.set(pageData.requester!.id, { ...pageData.requester!, displayRole: getRoleToDisplay(pageData.requester!.permissions), useSystemAvatar: false });
    }
    let promises = [];
    if (userIds.size > 0) {
      for (const userId of userIds) {
        if (users.has(userId)) continue; // Skip if already fetched
        promises.push(
          trpc.v3.user.getUserById
            .query({ id: userId })
            .then((res) => {
              let roleToUse = undefined;
              if (res.permissions.sitewide.includes(UserPermissions.C_System)) {
                roleToUse = UserPermissions.C_System;
              } else if (res.permissions.sitewide.includes(UserPermissions.C_Admin)) {
                roleToUse = UserPermissions.C_Admin;
              } else if (res.permissions.sitewide.includes(UserPermissions.C_Moderator)) {
                roleToUse = UserPermissions.C_Moderator;
              }
              users.set(userId, { ...res, useSystemAvatar: false, displayRole: roleToUse });
            })
            .catch((err) => {
              console.error(`Failed to fetch user ${userId}:`, err);
              users.set(userId, { id: userId, displayName: `Unknown User ${userId}`, avatarUrl: "/default-avatar.png", useSystemAvatar: true });
            })
        );
      }
    }
    await Promise.allSettled(promises);
  }

  // Message boxes
  let messageBox = $state<string>("");
  let isAllowedToSend = $derived.by(() => {
    if (!pageData.requestType.endsWith("report")) {
      return false;
    }
    if (user) {
      if (checkRoles(user, [UserPermissions.Requests_ManageAll], pageData.refrencedGameName)) {
        return true;
      }
      return pageData.accepted === null;
    }
  });
  let isSending = $state(false);
  async function sendMessage() {
    if (messageBox.trim() == "") return;
    isSending = true;
    await trpc.internal.requests.addMessage
      .mutate({
        id: pageData.id,
        message: messageBox.trim()
      })
      .then((res) => {
        messages = [
          ...messages,
          {
            userId: user!.id,
            message: messageBox,
            timestamp: new Date().toISOString()
          }
        ];
        messageBox = "";
        isSending = false;
      })
      .catch(handleTrpcErrorWithToast());
  }

  async function handleRequest(accepted: boolean) {
    await trpc.internal.requests.handleRequest
      .mutate({
        action: accepted ? `accept` : `decline`,
        id: pageData.id
      })
      .then(() => refreshAll())
      .catch(handleTrpcErrorWithToast());
  }
</script>

<div class="flex flex-row items-start justify-center gap-4" data-sveltekit-preload-code="false">
  <div class="flex w-sm max-w-sm flex-col gap-2">
    {#if pageData.refrencedThing && `oldId` in pageData.refrencedThing}
      <AssetCard asset={pageData.refrencedThing} size="large" alwaysShowHover />
    {:else if pageData.refrencedThing && `summary` in pageData.refrencedThing}
      <ModCard project={pageData.refrencedThing} />
    {:else if pageData.refrencedThing && `supportedGameVersions` in pageData.refrencedThing}
      {#await trpc.internal.getThings.getProject.query({ projectId: pageData.refrencedThing.projectId }) then project}
        <ModCard {project} version={pageData.refrencedThing} gameDisplayName={project.gameName} class="w-sm max-w-sm" />
      {/await}
      <VersionCard version={pageData.refrencedThing} />
    {/if}
    <div class="flex w-full flex-col items-start gap-2 rounded-lg bg-card p-4 shadow-md">
      <h1 class="text-2xl font-bold">{m[`requests.tableTitle`]({ type: getRequestTypeString(pageData.requestType) })}</h1>
      <p class="text-gray-500">{m[`requests.requestID`]({ id: pageData.id })}</p>
      <p class="text-gray-500">{m[`requests.status`]({ status: pageData.accepted === null ? m[`requests.notResolved`]() : pageData.accepted ? m[`requests.accepted`]() : m[`requests.rejected`]() })}</p>
      <p class="text-gray-500">{m[`requests.resolvedBy`]({ name: pageData.resolvedBy ?? m[`requests.notResolved`]() })}</p>
      <p class="text-gray-500">{m[`requests.createdBy`]({ name: users.get(pageData.requesterId)?.displayName || "Unknown User" })}</p>
      <p class="text-gray-500">{m[`requests.createdAt`]({ date: new Date(pageData.createdAt).toLocaleDateString() })}</p>
    </div>
  </div>
  <div class="flex w-full max-w-2xl flex-col">
    {#await populateUsers()}
      <p>{m[`loading`]()}</p>
    {:then}
      {#key messages}
        {#each messages as message}
          <RequestMessage
            accept={() => {
              handleRequest(true);
            }}
            reject={() => {
              handleRequest(false);
            }}
            {message}
            user={users.get(message.userId) || { id: -1, displayName: "Unknown User", avatarUrl: "", useSystemAvatar: true }}
            class="mb-4 w-full max-w-2xl"
          />
        {:else}
          <p class="text-muted-foreground">{m[`requests.noMessagesFound`]()}</p>
        {/each}
      {/key}
      {#if isAllowedToSend && pageData.accepted}
        <div class="flex flex-col items-end">
          <Textarea bind:value={messageBox} placeholder={m[`requests.typeYourMessageHere`]()} class="w-full" rows={5} />
          <Button disabled={isSending || messageBox.trim() == ""} variant="default" class="mt-2 w-32" onclick={sendMessage}>
            {m[`requests.submitMessage`]()}
            {#if isSending}
              <Spinner />
            {/if}
          </Button>
        </div>
      {/if}
    {:catch error}
      <p class="text-red-500">{m[`requests.errorLoadingMessages`]({ error: error.message })}</p>
    {/await}
  </div>
</div>

<!--
// dont try to read this. save yourself the pain
      message: `Request created by ${data.pageData?.requester?.displayName || "Unknown User"}\n\n${data.pageData.requester?.displayName} would like to ${data.pageData.requestType === RequestType.Credit ? `add you as a collaborator on` : data.pageData.requestType === RequestType.Link ? `add a related link to` : `report`} the asset "${data.pageData.refrencedAsset?.name || "Unknown Asset"}". ${data.user?.roles.includes(UserPermissions.Manage_All_Reports) && data.pageData.requestType !== RequestType.Report && data.user.id !== data.pageData.requesterId ? `Would you like to accept or reject this request?` : ``}`,
      timestamp: new Date(data.pageData.createdAt),
*/
-->
