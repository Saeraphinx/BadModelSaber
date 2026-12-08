<script lang="ts">
  import { LinkedAssetLinkType, Status, Tags, UserPermissions, type AssetApiV3 } from "#lib/scripts/from_backend/DBExtras.js";
  import AssetCard from "#lib/components/assets/AssetCard.svelte";
  import Badge from "#shadcn/components/ui/badge/badge.svelte";
  import Button from "#shadcn/components/ui/button/button.svelte";
  import * as Carousel from "#shadcn/components/ui/carousel/index.js";
  import Separator from "#shadcn/components/ui/separator/separator.svelte";
  import { type CarouselAPI } from "#shadcn/components/ui/carousel/context.js";
  import { BadgeAlert, ClipboardCopyIcon, CloudDownloadIcon, DownloadIcon, Edit, MegaphoneIcon, PlusIcon, SquarePenIcon, TrashIcon } from "@lucide/svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { navigating } from "$app/state";
  import Skeleton from "#shadcn/components/ui/skeleton/skeleton.svelte";
  import CarouselNavigator from "#lib/components/generic/CarouselNavigator.svelte";
  import { getOneClickUrl, getAssetDownloadUrl, parseErrorMessage, handleTrpcErrorWithToast, handleTrpcSuccessWithToast } from "#lib/scripts/utils/api.js";
  import ApprovalPopup from "#lib/components/dialogs/ApprovalDialog.svelte";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { getAssetTypeData, getLinkTypeDetails, getRenderingMethodString, getRenderingMethodSupportedGV, getStatusString } from "#lib/scripts/utils/stylizer.ts";
  import TagBadge from "#lib/components/assets/TagBadge.svelte";
  import Input from "#shadcn/components/ui/input/input.svelte";
  import Textarea from "#shadcn/components/ui/textarea/textarea.svelte";
  import TagPickerDialog from "#lib/components/dialogs/TagPickerDialog.svelte";
  import { zAsset } from "#lib/scripts/from_backend/validators.js";
  import { cn } from "#shadcn/utils";
  import LinkAssetDialog from "#lib/components/dialogs/LinkAssetDialog.svelte";
  import { refreshAll } from "$app/navigation";
  import AssetPreview from "#lib/components/assets/AssetPreview.svelte";
  import StatusHoverCard from "#lib/components/generic/StatusHoverCard.svelte";
  import DownloadButton from "#lib/components/generic/DownloadButton.svelte";
  import ReportDialog from "#lib/components/dialogs/ReportDialog.svelte";
  import { m } from "#lib/paraglide/messages.js";
  import { checkRoles } from "#lib/scripts/utils/checkRoles.js";
  import Markdown from "#lib/components/generic/Markdown.svelte";
  import * as Tabs from "#shadcn/components/ui/tabs/index.js";

  const { data: _internal } = $props();
  const { trpc, user, pageData } = $derived(_internal);
  const typeData = $derived.by(() => getAssetTypeData(pageData.type));

  let mobileView = new MediaQuery("max-width: 767px"); // something something inclusivity
  let iconApi = $state<CarouselAPI>();
  let relatedApi = $state<CarouselAPI>();
  let authorApi = $state<CarouselAPI>();
  let approvalDialog: ApprovalPopup;
  let reportDialog: ReportDialog;
  let addRelatedDialog: LinkAssetDialog;

  // #region Report
  let allowedToReport = $derived.by(() => {
    if (!user) return false;
    if (user.id === pageData.uploaderId) return false; // Can't report your own asset
    return true; // Allow reporting if the user is logged in and not the uploader
  });
  // #endregion
  // #region Editing
  let allowedToEdit = $derived.by(() => {
    if (!user) return false;
    if (checkRoles(user, [UserPermissions.Asset_EditAll], pageData.gameName)) return true;
    if (pageData.uploaderId === user.id) return true;
    return false;
  });
  let isEditing = $state<boolean>(false);
  // svelte-ignore state_referenced_locally
  let editName = $state<string>(pageData.name);
  // svelte-ignore state_referenced_locally
  let editDescription = $state<string>(pageData.description || "");
  // svelte-ignore state_referenced_locally
  let editTags = $state<Tags[]>((pageData.tags as Tags[]) || []);
  let openTagPicker = $state<boolean>(false);
  let isPendingSave = $derived.by(() => {
    return editName !== pageData.name || editDescription !== pageData.description || !editTags.every((tag) => pageData.tags.includes(tag));
  });
  let zAssetName = $derived.by(() => zAsset.shape.name.safeParse(editName));
  let zAssetDescription = $derived.by(() => zAsset.shape.description.safeParse(editDescription));
  let isBlurred = $derived<boolean>(pageData.tags.includes(Tags.NSFW));
  //#endregion

  // #region Edit Submissions
  function saveChanges() {
    if (!isPendingSave) {
      return;
    }

    if (!zAssetName.success && !zAssetDescription.success) {
      toast.error(m[`toasts.error.validation.title`]());
      return;
    }

    trpc.internal.updateThings.asset.updateAsset
      .mutate({
        id: pageData.id,
        data: {
          name: editName,
          description: editDescription,
          tags: editTags
        }
      })
      .then(
        handleTrpcSuccessWithToast(m[`toasts.save.success`](), false, () => {
          refreshAll().then(() => {
            isEditing = false;
          });
        })
      )
      .catch(handleTrpcErrorWithToast(m[`toasts.save.error`]()));
  }
  // #endregion

  // #region Loading
  let isRelatedLoading = $state<boolean>(true);
  let relatedAssets = $state<(AssetApiV3 & { linkType?: LinkedAssetLinkType })[]>([]);
  let isAuthorLoading = $state<boolean>(true);
  let authorAssets = $state<AssetApiV3[]>([]);

  async function fetchRelated() {
    isRelatedLoading = true;
    isAuthorLoading = true;
    let pa = Promise.resolve();
    if (pageData.linkedIds.length > 0) {
      pa = trpc.v3.assets.getMultipleAssetsById
        .query({ id: pageData.linkedIds.map((li) => li.id).splice(0, 15) })
        .then((res) => {
          let asserArr = Object.values(res);
          relatedAssets = asserArr.map((a) => ({ ...a, linkType: pageData.linkedIds.find((li) => li.id === a.id)?.linkType }));
          isRelatedLoading = false;
        })
        .catch(
          handleTrpcErrorWithToast(m[`toasts.failedTo.loadAssets`](), () => {
            isRelatedLoading = false;
          })
        );
    } else {
      isRelatedLoading = false;
    }
    let pb = trpc.v3.user.getAssetsByUserId
      .query({ id: pageData.uploaderId, limit: 15 })
      .then((res) => {
        authorAssets = res.assets.filter((i) => i.id !== pageData.id) || [];
        isAuthorLoading = false;
      })
      .catch(
        handleTrpcErrorWithToast(m[`toasts.failedTo.loadAssets`](), () => {
          isAuthorLoading = false;
        })
      );
    await Promise.all([pa, pb]);
  }

  onMount(async () => {
    fetchRelated();
  });

  $effect(() => {
    if (!navigating) return;
    isEditing = false;
    editName = pageData.name;
    editDescription = pageData.description || "";
    editTags = (pageData.tags as Tags[]) || [];
    openTagPicker = false;
    isBlurred = pageData.tags.includes(Tags.NSFW);
    fetchRelated();
  });
  // #endregion
</script>

<!-- #region Datatable -->
{#snippet dT_Regular(title = "Title", value = "", includeDiv = true)}
  {#if includeDiv}
    <div class="flex items-center justify-between">
      <span class="pr-1 text-muted-foreground">{title}</span>
      <span class="font-medium text-primary">{value}</span>
    </div>
  {:else}
    <span class="pr-1 text-muted-foreground">{title}</span>
    <span class="font-medium text-primary">{value}</span>
  {/if}
{/snippet}

{#snippet dataTable()}
  <!-- Shows upload date, license, etc in a table format -->
  <div class="mt-4 w-full rounded-lg border border-border bg-card p-4">
    <div class="flex flex-col gap-3 overflow-hidden">
      <div class="flex items-center justify-between">
        <span class="text-muted-foreground">{m[`common.dataTable.uploadedBy`]()}</span>
        <a href="/users/{pageData.uploaderId}" class="font-medium text-primary hover:underline">{pageData.uploader?.displayName}</a>
      </div>
      <div class="flex items-center justify-between">
        <span class="text-muted-foreground">{m[`common.dataTable.tags`]()}</span>
        <div class="flex max-w-[70%] flex-wrap justify-end gap-1">
          {#if !isEditing}
            {#each pageData.tags as tag}
              <TagBadge tag={tag as Tags} />
            {:else}
              <span class="text-muted-foreground">{m[`common.dataTable.noTags`]()}</span>
            {/each}
          {:else}
            {#each editTags as tag}
              <TagBadge tag={tag as Tags} />
            {/each}
            <Badge
              variant="default"
              class="cursor-pointer hover:bg-gray-600"
              onclick={() => {
                openTagPicker = true;
              }}
            >
              <SquarePenIcon />
            </Badge>
          {/if}
        </div>
      </div>
      {@render dT_Regular(m[`common.dataTable.type`](), typeData.combinedString)}
      {#if pageData.fileSize > 1024 * 1024}
        {@render dT_Regular(m[`common.dataTable.fileSize`](), `${(pageData.fileSize / (1024 * 1024)).toFixed(2)} MB`)}
      {:else}
        {@render dT_Regular(m[`common.dataTable.fileSize`](), `${(pageData.fileSize / 1024).toFixed(2)} KB`)}
      {/if}
      {#if pageData.renderingMethod}
        <div class="flex items-center justify-between">
          <span class="pr-1 text-muted-foreground">{m[`common.dataTable.renderingMethod`]()}</span>
          <span class="text-right font-medium text-primary">
            {getRenderingMethodString(pageData.renderingMethod)}
            <p class="text-xs text-muted-foreground">{getRenderingMethodSupportedGV(pageData.renderingMethod)}</p>
          </span>
        </div>
      {/if}
      <div class="flex items-center justify-between">
        <span class="pr-2 text-muted-foreground">{m[`common.dataTable.status`]()}</span>
        <StatusHoverCard status={pageData.status} type="asset" />
      </div>
      {#if pageData.license}
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground">{m[`common.dataTable.license`]()}</span>
          {#if pageData.licenseUrl}
            <a href={pageData.licenseUrl} target="_blank" rel="noopener noreferrer" class="font-medium text-primary hover:underline">{m[`common.dataTable.customLicense`]()}</a>
          {:else}
            <span class="font-medium">{pageData.license.toLocaleUpperCase()}</span>
          {/if}
        </div>
      {/if}
      {#if pageData.sourceUrl}
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground">{m[`common.dataTable.source`]()}</span>
          <a href={pageData.sourceUrl} target="_blank" rel="noopener noreferrer" class="font-medium text-primary hover:underline">{m[`common.dataTable.viewSource`]()}</a>
        </div>
      {/if}
      {@render dT_Regular(m[`common.dataTable.uploadAt`](), new Date(pageData.createdAt).toLocaleString())}
      {@render dT_Regular(m[`common.dataTable.lastUpdated`](), new Date(pageData.updatedAt).toLocaleString())}
      <div class="flex items-center justify-between overflow-ellipsis">
        <span class="text-muted-foreground">{m[`common.dataTable.fileHash`]()}</span>
        <div class="flex max-w-[70%] flex-row items-center justify-end gap-2">
          <div class="block max-w-full overflow-hidden overflow-ellipsis whitespace-nowrap">
            <span class="w-full font-mono" title={pageData.fileHash}>{pageData.fileHash}</span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            title={m[`assets.copyFileHash`]()}
            onclick={() => {
              navigator.clipboard.writeText(pageData.fileHash);
              toast.success(m[`assets.fileHashCopied`]());
            }}
          >
            <ClipboardCopyIcon />
          </Button>
        </div>
      </div>
    </div>
  </div>
{/snippet}
<!-- #endregion -->

<!-- #region Carousel -->
{#snippet iconCarousel()}
  <Carousel.Root
    setApi={(api) => {
      iconApi = api;
    }}
    opts={{ loop: true }}
  >
    <Carousel.Content>
      {#each pageData.iconUrls as icon}
        <Carousel.Item>
          <div class="relative mx-8 overflow-hidden rounded-2xl">
            <img src={icon} alt="Icon for {pageData.name}" class="h-full w-full rounded-2xl transition-all duration-300 {isBlurred ? `blur-2xl` : ``}" />
            {#if isBlurred}
              <div class="absolute top-0 left-0 flex h-full w-full flex-col items-center justify-center">
                <p class="text-green">{m[`assets.nsfwWarning`]()}</p>
                <Button onclick={() => (isBlurred = false)}>{m[`common.buttons.unhide`]()}</Button>
              </div>
            {/if}
          </div>
        </Carousel.Item>
      {/each}
    </Carousel.Content>
    {#if iconApi && pageData.iconUrls.length > 1}
      <CarouselNavigator api={iconApi} numberOfDots={pageData.iconUrls.length} />
    {/if}
  </Carousel.Root>
{/snippet}

{#snippet assetCarousel(assets: (AssetApiV3 & { linkType?: LinkedAssetLinkType })[], isLoading: boolean, apiType: `author` | `related`, title = "Related Assets", ifNoFound = "No related assets found.", guessNumber = 5)}
  <div class="w-full px-2">
    <div class="flex items-center justify-between">
      <span class="text-lg font-semibold">{title}</span>
      {#if apiType === "related" && isEditing}
        <Button onclick={() => addRelatedDialog?.showDialog(pageData.id)}>
          <PlusIcon />
          {m[`assets.carousels.addRelatedAsset`]()}
        </Button>
      {/if}
    </div>
    {#if assets.length === 0 && !isLoading}
      <div class="flex w-full items-center justify-center">
        <span class="w-2xl py-8 text-center text-gray-500 dark:text-gray-400">{ifNoFound}</span>
      </div>
    {:else}
      <Carousel.Root
        class="w-full"
        setApi={(api) => {
          if (apiType === "related") {
            relatedApi = api;
          } else if (apiType === "author") {
            authorApi = api;
          }
        }}
        opts={{ loop: true }}
      >
        <Carousel.Content class="-ml-4">
          {#if isLoading}
            {#each { length: guessNumber }}
              <Carousel.Item class="basis-auto pl-4">
                <Skeleton class="h-48 w-48 rounded-2xl bg-gray-400/20" />
              </Carousel.Item>
            {/each}
          {:else}
            {#each assets as asset}
              <Carousel.Item class="basis-auto pl-4">
                <AssetCard {asset} size="normal" />
                {#if asset.linkType}
                  {let linkTypeDetails = getLinkTypeDetails(asset.linkType)}
                  <div class="-mt-6 rounded-b-md bg-neutral-900 pt-7 pb-0.5 text-center">
                    <Badge variant="outline" class={linkTypeDetails.badgeClass}>{linkTypeDetails.label}</Badge>
                  </div>
                {/if}
              </Carousel.Item>
            {/each}
          {/if}
        </Carousel.Content>
        {#if apiType === "related" && relatedApi}
          <CarouselNavigator api={relatedApi} numberOfDots={assets.length} showOnlyOne={true} />
        {:else if apiType === "author" && authorApi}
          <CarouselNavigator api={authorApi} numberOfDots={assets.length} showOnlyOne={true} />
        {/if}
      </Carousel.Root>
    {/if}
  </div>
{/snippet}
<!-- #endregion -->

<!-- #region Buttons -->
{#snippet buttons(center = mobileView.current)}
  <div class={cn("flex flex-row flex-wrap items-center gap-2", center ? "justify-center" : "justify-start")}>
    {#if !isEditing}
      <DownloadButton downloadType="asset" status={pageData.status} variant="default" href={getAssetDownloadUrl(pageData)}>
        <DownloadIcon />
        {m[`common.buttons.download`]()}
      </DownloadButton>
      <DownloadButton downloadType="asset" status={pageData.status} variant="secondary" href={getOneClickUrl(pageData)}>
        <CloudDownloadIcon />
        {m[`common.buttons.oneClickInstall`]()}
      </DownloadButton>
      {#if allowedToReport}
        <Button
          variant="destructive"
          onclick={() => {
            reportDialog?.showDialog(pageData.id, pageData.name, `asset`);
          }}
        >
          <MegaphoneIcon />
          {m[`common.buttons.report`]()}
        </Button>
      {/if}
      {#if user && user.id === pageData.uploaderId && pageData.status === Status.Private}
        <div class="animated-rainbow-border">
          <Button
            variant="secondary"
            onclick={() => {
              trpc.internal.updateThings.asset.submitAssetForApproval.mutate({ id: pageData.id }).then(handleTrpcSuccessWithToast(m[`toasts.submit.success`](), true)).catch(handleTrpcErrorWithToast(m[`toasts.submit.error`]()));
            }}
          >
            <BadgeAlert />
            {m[`common.buttons.submitForApproval`]()}
          </Button>
        </div>
      {/if}
      {#if user && checkRoles(user, [UserPermissions.Asset_Approval], pageData.gameName)}
        <Button
          variant="secondary"
          onclick={() => {
            approvalDialog?.showDialog(pageData.id, pageData.name, `asset`, pageData.status);
          }}
        >
          <BadgeAlert />
          {m[`common.buttons.approvalDialog`]()}
        </Button>
      {/if}
      {#if user && user.id === pageData.uploaderId && (pageData.status === Status.Public || pageData.status === Status.Unverified || pageData.status === Status.Queue)}
        <Button
          variant="destructive"
          onclick={() => {
            trpc.internal.updateThings.asset.removeAssetByAuthor.mutate({ id: pageData.id }).then(handleTrpcSuccessWithToast(m[`toasts.save.success`](), true)).catch(handleTrpcErrorWithToast(m[`toasts.save.error`]()));
          }}
        >
          <TrashIcon />
          {m[`assets.privateAsset`]()}
        </Button>
      {/if}
    {/if}
    {#if allowedToEdit}
      {#if isEditing}
        <Button
          variant="default"
          disabled={!isPendingSave || !zAssetName.success || !zAssetDescription.success}
          onclick={() => {
            saveChanges();
          }}
        >
          {m[`dialogs.saveChanges`]()}
        </Button>
        <Button
          variant="secondary"
          onclick={() => {
            isEditing = !isEditing;
            editName = pageData.name;
            editDescription = pageData.description || "";
            editTags = (pageData.tags as Tags[]) || [];
          }}
        >
          {m[`dialogs.discardChanges`]()}
        </Button>
      {:else}
        <Button
          variant="secondary"
          onclick={() => {
            isEditing = !isEditing;
          }}
        >
          <Edit />
          {m[`dialogs.edit`]()}
        </Button>
      {/if}
    {/if}
  </div>
{/snippet}
<!-- #endregion -->

<!-- #region Editable Fields -->
{#snippet title(center = mobileView.current)}
  <div class={cn("mb-2 w-full text-center", center ? "text-center" : "text-left")}>
    {#if isEditing}
      <div class="flex w-full flex-col">
        <Input aria-invalid={!zAssetName.success} type="text" bind:value={editName} placeholder={m[`assets.namePlaceholder`]()} class="mb-2 w-full" />
        {#if !zAssetName.success}
          <span class="mt-1 text-sm text-red-500">{parseErrorMessage(zAssetName.error)}</span>
        {/if}
      </div>
    {:else}
      <span class="text-3xl font-bold">{pageData.name}</span>
    {/if}
  </div>
{/snippet}

{#snippet description()}
  {#if isEditing}
    <Tabs.Root value="edit" class="w-full">
      <Tabs.List class="mb-2 border-b border-border bg-transparent">
        <Tabs.Trigger value="edit">
          {m[`dialogs.edit`]()}
        </Tabs.Trigger>
        <Tabs.Trigger value="preview">
          {m[`dialogs.preview`]()}
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="edit">
        <Textarea aria-invalid={!zAssetDescription.success} bind:value={editDescription} placeholder={m[`assets.descriptionPlaceholder`]()} class="mb-2 min-h-64 w-full" />
        {#if !zAssetDescription.success}
          <span class="mt-1 text-sm text-red-500">{parseErrorMessage(zAssetDescription.error)}</span>
        {/if}
      </Tabs.Content>
      <Tabs.Content value="preview">
        <Markdown markdown={editDescription || m[`common.noDescription`]()} class="text-lg text-wrap wrap-anywhere text-gray-500 dark:text-gray-400" />
      </Tabs.Content>
    </Tabs.Root>
  {:else}
    {#if pageData.status === Status.Verified}
      <Markdown markdown={pageData.description || m[`common.noDescription`]()} class="text-lg text-wrap wrap-anywhere text-gray-500 dark:text-gray-400" />
    {:else}
      <span class="text-lg text-wrap wrap-anywhere text-gray-500 dark:text-gray-400">{pageData.description || m[`common.noDescription`]()}</span>
    {/if}
  {/if}
{/snippet}
<!-- #endregion -->

<div class="nod-md:p-4 m-auto flex max-w-6xl flex-col items-center rounded-2xl bg-background">
  <div class="flex w-full flex-col md:flex-row">
    <div class="flex w-auto min-w-[40%] flex-col items-center md:max-w-[50%]">
      {#if mobileView.current}
        {@render title()}
      {/if}
      {@render iconCarousel()}
      {#if !mobileView.current}
        {@render dataTable()}
      {/if}
    </div>
    <div class="mx-6 mt-2 flex flex-col md:max-w-[58%]">
      <div class="flex flex-col">
        {#if !mobileView.current}
          {@render title()}
        {/if}
        {@render buttons()}
        <Separator class="my-4 w-full" />
        {@render description()}
        <Separator class="my-4 w-full" />
        <span class="text-lg font-semibold">{m[`assets.preview.header`]()}</span>
        <AssetPreview asset={pageData} />
        <Separator class="my-4 w-full" />
        {#key relatedAssets}
          {@render assetCarousel(relatedAssets, isRelatedLoading, `related`, m[`assets.carousels.relatedAssets`](), m[`assets.carousels.relatedAssetsNoneFound`]())}
        {/key}
        <Separator class="my-4 w-full" />
        {#key authorAssets}
          {@render assetCarousel(authorAssets, isAuthorLoading, `author`, m[`assets.carousels.authorAssets`]({ name: pageData.uploader?.displayName ?? `` }), m[`assets.carousels.authorAssetsNoneFound`]({ name: pageData.uploader?.displayName ?? `` }))}
        {/key}
        {#if mobileView.current}
          {@render dataTable()}
        {/if}
      </div>
    </div>
  </div>
</div>

<ApprovalPopup bind:this={approvalDialog} />
<LinkAssetDialog bind:this={addRelatedDialog} />
<TagPickerDialog bind:open={openTagPicker} bind:selectedTags={editTags} showInternalTags={checkRoles(user, [UserPermissions.Asset_InternalTags], pageData.gameName)} type={pageData.type} />
<ReportDialog bind:this={reportDialog} />

<style>
  @property --angle {
    syntax: "<angle>";
    initial-value: 0deg;
    inherits: false;
  }

  .animated-rainbow-border {
    position: relative;
    background: white;
    padding: 2px;
    border-radius: 10px;
    isolation: isolate; /* Creates a new stacking context */
    overflow: hidden;
  }

  .animated-rainbow-border::before {
    content: "";
    position: absolute;
    inset: -1px;
    background: conic-gradient(from var(--angle), red, orange, yellow, green, rgb(104, 104, 255), rgb(167, 53, 248), red);
    border-radius: inherit;
    z-index: -1;
    animation: rotate 3s linear infinite;
  }

  @keyframes rotate {
    to {
      --angle: 360deg;
    }
  }
</style>
