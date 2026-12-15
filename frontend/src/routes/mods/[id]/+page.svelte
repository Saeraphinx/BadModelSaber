<script lang="ts">
  import { navigating } from "$app/state";
  import ApprovalDialog from "#lib/components/dialogs/ApprovalDialog.svelte";
  import CodeDialog from "#lib/components/dialogs/CodeDialog.svelte";
  import Markdown from "#lib/components/generic/Markdown.svelte";
  import VersionCard from "#lib/components/mods/VersionCard.svelte";
  import { availableLocales, Status, type UserApiV3, UserPermissions } from "#lib/scripts/from_backend/DBExtras.js";
  import { checkRoles, getAllowedVersionStatuses, checkAllowApproval, checkAllowStatusHistory, checkAllowEdit, checkAllowTranslate, checkAllowUploadVersion } from "#lib/scripts/utils/checkRoles.ts";
  import { getRelativeTimeString, getStatusString } from "#lib/scripts/utils/stylizer.js";
  import { Separator } from "#shadcn/components/ui/separator/index.js";
  import * as Tooltip from "#shadcn/components/ui/tooltip/index.js";
  import Input from "#shadcn/components/ui/input/input.svelte";
  import { Button } from "#shadcn/components/ui/button/index.js";
  import { Label } from "#shadcn/components/ui/label/index.js";
  import * as Tabs from "#shadcn/components/ui/tabs/index.js";
  import Textarea from "#shadcn/components/ui/textarea/textarea.svelte";
  import * as Select from "#shadcn/components/ui/select/index.js";
  import * as HoverCard from "#shadcn/components/ui/hover-card/index.js";
  import { SquarePenIcon, LanguagesIcon, PlusIcon, UploadIcon, BadgeInfoIcon, InfoIcon } from "@lucide/svelte";
  import UserBadge from "#lib/components/users/UserBadge.svelte";
  import UserSelectionDialog from "#lib/components/dialogs/UserSelectionDialog.svelte";
  import { zProject } from "#lib/scripts/from_backend/validators.js";
  import { toast } from "svelte-sonner";
  import { getProjectThumbnailUrl, handleTrpcErrorWithToast, handleTrpcSuccessWithToast, parseErrorMessage } from "#lib/scripts/utils/api.js";
  import { refreshAll } from "$app/navigation";
  import ReportDialog from "#lib/components/dialogs/ReportDialog.svelte";
  import StatusHoverCard from "#lib/components/generic/StatusHoverCard.svelte";
  import { m } from "#lib/paraglide/messages.js";
  import { getLocale } from "#lib/paraglide/runtime.js";
  import Spinner from "../../../lib/shadcn/components/ui/spinner/spinner.svelte";
  import Checkbox from "../../../lib/shadcn/components/ui/checkbox/checkbox.svelte";

  const { data: _internal } = $props();
  const {
    pageData: {
      pnv: { project, versions },
      games: { game, gameVersions }
    },
    user,
    trpc
  } = $derived(_internal);

  // svelte-ignore non_reactive_update
  let approvalDialog = $state<ApprovalDialog>();
  // svelte-ignore non_reactive_update
  let codeDialog = $state<CodeDialog>();
  // svelte-ignore non_reactive_update
  let userSelectionDialog = $state<UserSelectionDialog>();
  // svelte-ignore non_reactive_update
  let reportDialog = $state<ReportDialog>();

  // #region Permissions
  let shouldAllowApproval = $derived.by(() => checkAllowApproval(user, project));
  let shouldAllowStatusHistory = $derived.by(() => checkAllowStatusHistory(user, project, versions));
  let shouldAllowEdit = $derived.by(() => checkAllowEdit(user, project));
  let shouldAllowTranslation = $derived.by(() => checkAllowTranslate(user, project));
  let shouldAllowUploadVersion = $derived.by(() => checkAllowUploadVersion(user, project));

  let isAuthor = $derived.by(() => {
    if (!user) return false;
    return project.authors.some((a) => a.id === user.id);
  });

  let isContributor = $derived.by(() => {
    if (!user) return false;
    return project.collaboratorIds.some((c) => c === user.id);
  });

  let allowedStatuses = $derived.by(() => {
    //console.log("isAuthor:", isAuthor, "isContributor:", isContributor);
    return getAllowedVersionStatuses(user, isAuthor || isContributor, project.gameName);
  });

  // svelte-ignore state_referenced_locally
  let enabledStatuses: Status[] = $state(Array.from(new Set(versions.map((v) => v.status).filter((s) => allowedStatuses.includes(s)))));
  // #endregion
  // #region Edit & Translate
  let isEditing = $state(false);
  let editedName = $state(``);
  let editedSummary = $state(``);
  let editedDescription = $state(``);
  let editedCategory = $state(``);
  let editedAuthors = $state<UserApiV3[]>([]);
  let editedCollaborators = $state<UserApiV3[]>([]);
  let editedGitUrl = $state(``);
  let editedEncoreUrl: string | null = $state(null);
  let editedIconFile: FileList | undefined = $state();

  let isTranslating = $state(false);
  let translatingLanguage = $state(``);
  let translationName = $state(``);
  let translationDescription = $state(``);
  let translationSummary = $state(``);

  $effect(() => {
    if (!navigating) return;
    isEditing = false;
    editedName = project.name;
    editedSummary = project.summary;
    editedDescription = project.description;
    editedCategory = project.category;
    editedAuthors = project.authors;
    editedGitUrl = project.gitUrl;
    editedEncoreUrl = project.encoreRepoUrl;
    //editedCollaborators // gets loaded below

    isTranslating = false;
    translatingLanguage = ``;
    translationName = ``;
    translationDescription = ``;
    translationSummary = ``;
  });

  let isSaving = $state(false);
  function onSaveChangesEditing() {
    let userIds = editedAuthors.map((a) => a.id);
    let collaboratorIds = editedCollaborators.map((c) => c.id);
    let parsed = zProject
      .pick({
        name: true,
        summary: true,
        description: true,
        category: true,
        gitUrl: true,
        encoreRepoUrl: true,
        authorIds: true,
        collaboratorIds: true
      })
      .safeParse({
        name: editedName,
        summary: editedSummary,
        description: editedDescription,
        category: editedCategory,
        gitUrl: editedGitUrl,
        encoreRepoUrl: editedEncoreUrl,
        authorIds: userIds,
        collaboratorIds: collaboratorIds
      });

    if (!parsed.success) {
      toast.error(m[`toasts.error.validation.title`](), { description: m[`toasts.error.validation.missingFields`]() });
      return;
    }

    isSaving = true;
    trpc.internal.updateThings.project.updateProject
      .mutate({
        id: project.id,
        data: parsed.data
      })
      .then(
        handleTrpcSuccessWithToast(m[`toasts.save.success`](), false, () => {
          refreshAll().then(() => {
            isEditing = false;
            isSaving = false;
          });
        })
      )
      .catch(handleTrpcErrorWithToast(m[`toasts.save.error`]()));
  }

  function onSaveChangesTranslating(type: `name` | `summary` | `description`) {
    let stringToUse: string = "";
    if (type === `name`) stringToUse = translationName;
    else if (type === `summary`) stringToUse = translationSummary;
    else if (type === `description`) stringToUse = translationDescription;

    if (!stringToUse || stringToUse.trim() === ``) {
      toast.error(m[`toasts.error.validation.title`](), { description: m[`toasts.error.validation.missingFields`]() });
      return;
    }

    isSaving = true;
    trpc.internal.translation.createOrUpdateTranslationForProject
      .mutate({
        id: project.id,
        contentType: type,
        language: translatingLanguage,
        translatedString: stringToUse
      })
      .then(
        handleTrpcSuccessWithToast(m[`toasts.save.success`](), false, () => {
          isSaving = false;
        })
      )
      .catch(handleTrpcErrorWithToast(m[`toasts.save.error`](), () => (isSaving = false)));
  }

  let allTranslations: Awaited<ReturnType<typeof trpc.internal.translation.getTranslationsForProject.query>> = [];
  async function getCurrentTranslation(forceRefresh = false) {
    if (forceRefresh || allTranslations.length === 0) {
      await trpc.internal.translation.getTranslationsForProject
        .query({
          id: project.id
        })
        .then((translations) => {
          allTranslations = translations;
        });
    }

    translationName = allTranslations.find((t) => t.language === translatingLanguage && t.contentType === `name`)?.translatedString || ``;
    translationSummary = allTranslations.find((t) => t.language === translatingLanguage && t.contentType === `summary`)?.translatedString || ``;
    translationDescription = allTranslations.find((t) => t.language === translatingLanguage && t.contentType === `description`)?.translatedString || ``;
  }

  function fetchGithubReadme() {
    if (!project.gitUrl) {
      toast.error(m[`toasts.error.validation.title`](), { description: m[`toasts.error.validation.invalidUrl`]() });
      return;
    }

    let regex = project.gitUrl.match(/https:\/\/github.com[\/:]([^\/:]+)\/(.+)/i);
    if (!regex || regex.length === 0) {
      toast.error(m[`toasts.error.validation.title`](), { description: m[`toasts.error.validation.invalidUrl`]() });
      return;
    }

    fetch(`https://raw.githubusercontent.com/${regex[1]}/${regex[2]}/refs/heads/main/README.md`)
      .then((res) => {
        if (!res.ok) {
          // Try fetching from master branch if main branch doesn't exist
          return fetch(`https://raw.githubusercontent.com/${regex[1]}/${regex[2]}/refs/heads/master/README.md`).then((res) => {
            if (!res.ok) {
              toast.error(m[`toasts.error.generic`](), { description: m[`mods.createProject.fetchReadmeError`]() });
              return;
            }
            return res.text().then((text) => {
              editedDescription = text || "";
              toast.success(m[`mods.createProject.fetchReadmeSuccess`]());
            });
          });
        }
        return res.text().then((text) => {
          editedDescription = text || "";
          toast.success(m[`mods.createProject.fetchReadmeSuccess`]());
        });
      })
      .catch((e) => {
        toast.error(m[`toasts.error.generic`](), {
          description: parseErrorMessage(e)
        });
      });
  }
  // #endregion
</script>

<div class="m-auto flex w-[90%] max-w-[95%] flex-col gap-4">
  <!-- Top Bar -->
  <div class="flex grow flex-row items-center not-md:flex-col">
    <img src={getProjectThumbnailUrl(project)} alt="Project Thumbnail" class="h-32 w-32 rounded-lg object-cover" />
    <!-- <Skeleton class="w-32 h-32 rounded-lg" /> -->
    <div class="ml-4 flex flex-col">
      <div class="flex items-center">
        <h1 class="mb-1 text-3xl font-bold">{project.translation && project.translation.name ? `${project.translation.name} | ` : ``}{project.name}</h1>
        {#if project.name !== project.nameId}
          <span class="ml-2 font-mono text-gray-500">({project.nameId})</span>
        {/if}
      </div>
      <p class="mb-2 text-gray-600">{project.translation && project.translation.summary ? project.translation.summary : project.summary}</p>
      <div class="mb-2 flex items-center gap-2 not-md:justify-center">
        {#each project.authors as author (author.id)}
          <UserBadge user={author} />
        {/each}
      </div>
    </div>
    <div class="ml-auto grid grid-cols-1 gap-2 not-md:w-full not-md:grid-cols-2">
      {#if project.status === Status.Private && !isEditing && !isTranslating && shouldAllowEdit}
        <Button
          variant="outline"
          onclick={() => {
            trpc.internal.updateThings.project.makePublic
              .mutate({ id: project.id })
              .then(() => {
                toast.success(m[`toasts.save.success`]());
                refreshAll();
              })
              .catch((e) => {
                toast.error(m[`toasts.error.generic`](), { description: parseErrorMessage(e) });
              });
          }}>{m[`mods.makePublic`]()}</Button
        >
      {/if}
      {#if shouldAllowEdit}
        {#if !isEditing && !isTranslating}
          <Button variant="outline" class="ml-auto w-full" onclick={() => (isEditing = true)}>
            <SquarePenIcon />
            {m[`dialogs.edit`]()}
          </Button>
        {/if}
      {/if}
      {#if shouldAllowTranslation}
        {#if !isTranslating && !isEditing}
          <Button variant="outline" class="ml-auto w-full" onclick={() => (isTranslating = true)}>
            <LanguagesIcon />
            {m[`dialogs.translate`]()}
          </Button>
        {/if}
      {/if}
      {#if shouldAllowApproval}
        <Button variant="outline" class="ml-auto w-full" onclick={() => approvalDialog?.showDialog(project.id, project.name, `project`, project.status)}>
          <BadgeInfoIcon />
          {m[`common.buttons.approvalDialog`]()}
        </Button>
      {/if}
    </div>
  </div>
  <Separator />
  <div class="flex flex-row gap-4 not-md:flex-col-reverse">
    <!-- Version List -->
    <div class="w-md not-md:w-full not-md:max-w-full md:max-w-sm">
      {#if shouldAllowUploadVersion}
        <div class="mx-1 flex flex-row items-center justify-between">
          <h2 class="text-xl font-bold">{m[`mods.uploadNewVersion`]()}</h2>
          <Button variant="outline" href="/create/project/{project.id}"><UploadIcon />{m[`mods.uploadNewVersionButton`]()}</Button>
        </div>
        <Separator class="my-4" />
      {/if}
      {#if allowedStatuses.length !== 1}
        <div class="mx-1 flex flex-row items-center justify-between">
          <p class="text-base font-bold">{m[`common.dataTable.status`]()}</p>
          <div class="flex flex-row flex-wrap justify-end gap-x-2">
            {#each allowedStatuses as status}
              <Button
                variant="ghost"
                size="sm"
                class="p-0"
                onclick={() => {
                  if (enabledStatuses.includes(status)) {
                    enabledStatuses = enabledStatuses.filter((s) => s !== status);
                  } else {
                    enabledStatuses = [...enabledStatuses, status];
                  }
                }}
              >
                <StatusHoverCard {status} type="mod" enableHover={false} isMuted={!enabledStatuses.includes(status)} />
              </Button>
            {/each}
          </div>
        </div>
        <Separator class="my-4" />
      {/if}
      <div class="flex flex-col gap-2">
        {#each versions.filter((v) => enabledStatuses.includes(v.status)) as version}
          <VersionCard
            {version}
            approvalDialog={shouldAllowApproval ? approvalDialog : undefined}
            showStatusHistory={shouldAllowStatusHistory}
            {codeDialog}
            isEditable={shouldAllowEdit}
            // @ts-expect-error gameVersions might not match the expected type in VersionCard
            {gameVersions}
            showUserQueueOptions={isAuthor || version.uploaderId == user?.id}
            reportDialog={shouldAllowEdit || !user ? undefined : reportDialog}
          />
        {:else}
          <p class="text-center text-gray-500">{m[`mods.noVersionsFound`]()}</p>
        {/each}
      </div>
    </div>
    <div class="w-full overflow-hidden">
      <!-- Databar -->
      <div class="mb-4 flex items-center justify-evenly rounded-md bg-card p-4">
        <div class="flex flex-col items-center justify-center text-center">
          <p class="text-sm text-gray-500">{m[`common.dataTable.status`]()}</p>
          <StatusHoverCard status={project.status} type="mod" enableHover={false} textSize="base-bold" />
          <!-- <p class="text-base font-bold">{getStatusString(project.status)}</p> -->
        </div>
        <div class="flex flex-col items-center justify-center text-center">
          <p class="text-sm text-gray-500">{m[`common.dataTable.game`]()}</p>
          <p class="text-base font-bold">{game.displayName}</p>
        </div>
        <div class="flex flex-col items-center justify-center text-center">
          <p class="text-sm text-gray-500">{m[`common.dataTable.category`]()}</p>
          <p class="text-base font-bold">{project.category}</p>
        </div>
        <div class="flex flex-col items-center justify-center text-center">
          <p class="text-sm text-gray-500">{m[`common.dataTable.moreInfo`]()}</p>
          <a class="text-base font-bold transition-colors hover:text-blue-400" href={project.gitUrl} target="_blank" rel="noopener noreferrer"
            >{[`github.com`, `gitlab.com`, `git.gay`, `codeberg.org`].some((domain) => project.gitUrl.includes(domain)) ? m[`common.dataTable.sourceUrl`]() : m[`common.dataTable.websiteUrl`]()}</a
          >
        </div>
        <div class="flex flex-col items-center justify-center text-center">
          <p class="text-sm text-gray-500">{m[`common.dataTable.created`]()}</p>
          <Tooltip.Root>
            <Tooltip.Trigger class="text-base font-bold">
              {getRelativeTimeString(new Date(project.createdAt))}
            </Tooltip.Trigger>
            <Tooltip.Content class="rounded-md bg-card p-2 text-sm text-card-foreground">
              {new Date(project.createdAt).toLocaleString()}
            </Tooltip.Content>
          </Tooltip.Root>
        </div>
      </div>
      <!-- Description/edit window -->
      {#if isEditing}
        <div class="mx-2 flex flex-col gap-4">
          <div class="grid grid-cols-[1fr_6fr] gap-2">
            <Label for="icon">{m[`common.dataTable.icon`]()}</Label>
            <div class="flex flex-row items-center gap-2">
              <Input id="icon" type="file" accept="image/*" bind:files={editedIconFile} />
              <Button
                variant="outline"
                disabled={!editedIconFile || editedIconFile?.length === 0}
                onclick={() => {
                  if (!editedIconFile || editedIconFile.length === 0) {
                    toast.error(m[`toasts.error.validation.title`](), { description: m[`toasts.error.validation.invalidFile`]() });
                    return;
                  }
                  let formData = new FormData();
                  formData.append("id", project.id.toString());
                  formData.append("icon", editedIconFile[0]);
                  trpc.internal.updateThings.project.updateProjectIcon.mutate(formData).then(handleTrpcSuccessWithToast(m[`toasts.save.success`](), true)).catch(handleTrpcErrorWithToast(m[`toasts.save.error`]()));
                }}
              >
                {m[`mods.uploadAndSaveIcon`]()}
              </Button>
            </div>
            <Label for="name">{m[`common.dataTable.name`]()}</Label>
            <Input id="name" bind:value={editedName} />
            {#if checkRoles(user, { hasAllOf: [UserPermissions.Mods_Approval, UserPermissions.Mods_EditAll] }, project.gameName)}
              {let editedNameId = $state(project.nameId)}
              <Label for="nameId">{m[`common.dataTable.nameId`]()}</Label>
              <div class="flex flex-row items-center gap-2">
                <Input id="nameId" bind:value={editedNameId} />
                <Button
                  variant="outline"
                  disabled={!editedNameId || editedNameId.trim() === ""}
                  onclick={() => {
                    if (!editedNameId || editedNameId.trim() === "") {
                      toast.error(m[`toasts.error.validation.title`](), { description: m[`toasts.error.validation.invalidFile`]() });
                      return;
                    }
                    trpc.internal.admin.project.setNameId.mutate({ id: project.id, nameId: editedNameId }).then(handleTrpcSuccessWithToast(m[`toasts.save.success`](), true)).catch(handleTrpcErrorWithToast(m[`toasts.save.error`]()));
                  }}
                >
                  {m[`dialogs.save`]()}
                </Button>
              </div>
            {/if}
            <Label for="summary">{m[`common.dataTable.summary`]()}</Label>
            <Input id="summary" bind:value={editedSummary} />
            <Label for="sourceurl">{m[`common.dataTable.sourceUrl`]()}</Label>
            <Input id="sourceurl" bind:value={editedGitUrl} />
            <span class="flex flex-row items-center gap-1">
              <Label for="encoreUrl">{m[`common.dataTable.encoreRepoUrl`]()}</Label>
              <HoverCard.Root>
                <HoverCard.Trigger>
                  <InfoIcon class="h-4 w-4" />
                </HoverCard.Trigger>
                <HoverCard.Content>
                  <p class="text-base font-semibold">{m[`mods.createProject.encoreRepoAbout`]()}</p>
                  <p class="text-sm text-muted-foreground">{m[`mods.createProject.encoreRepoAboutDescription`]()}</p>
                </HoverCard.Content>
              </HoverCard.Root>
            </span>
            <Input id="encoreUrl" bind:value={editedEncoreUrl} />
            <Label for="category">{m[`common.dataTable.category`]()}</Label>
            <Select.Root type="single" bind:value={editedCategory}>
              <Select.Trigger class="w-full" id="category">
                {editedCategory}
              </Select.Trigger>
              <Select.Content class="w-full">
                {#if (project.category === `Mod Loader` || checkRoles(user, [UserPermissions.Mods_Approval], project.gameName)) && game.categories.includes(`Mod Loader`)}
                  <Select.Item value={`Mod Loader`}>Mod Loader</Select.Item>
                {/if}
                {#if (project.category === `Core` || checkRoles(user, [UserPermissions.Mods_Approval], project.gameName)) && game.categories.includes(`Core`)}
                  <Select.Item value={`Core`}>Core</Select.Item>
                {/if}
                {#if (project.category === `Essential` || checkRoles(user, [UserPermissions.Mods_Approval], project.gameName)) && game.categories.includes(`Essential`)}
                  <Select.Item value={`Essential`}>Essential</Select.Item>
                {/if}
                {#each game.categories.filter((v) => v !== `Core` && v !== `Essential` && v !== `Mod Loader`) || [] as category}
                  <Select.Item value={category}>{category}</Select.Item>
                {/each}
              </Select.Content>
            </Select.Root>
            <Label for="authors">{m[`common.dataTable.authors`]()}</Label>
            <div class="flex flex-row items-center justify-start gap-2" id="authors">
              {#each editedAuthors as author, index (author.id)}
                <UserBadge user={author} onClick={() => (editedAuthors = editedAuthors.filter((_, i) => i !== index))} />
              {/each}
              <Button
                variant="ghost"
                class="rounded-full"
                size="sm"
                onclick={() =>
                  userSelectionDialog?.showDialog((selectedUser) => {
                    editedAuthors = [...editedAuthors, selectedUser];
                  })}
              >
                <PlusIcon class="h-2 w-2" />
              </Button>
            </div>
            <Label for="authors">{m[`common.dataTable.collaborators`]()}</Label>
            <div class="flex flex-row items-center justify-start gap-2" id="collaborators">
              {#await (async () => {
                editedCollaborators = await Promise.all(project.collaboratorIds.map((id) => trpc.v3.user.getUserById.query({ id })));
              })()}
                <Spinner class="h-4 w-4" />
              {:then _}
                {#each editedCollaborators as collaborator, index (collaborator.id)}
                  <UserBadge user={collaborator} onClick={() => (editedCollaborators = editedCollaborators.filter((_, i) => i !== index))} />
                {/each}
                <Button
                  variant="ghost"
                  class="rounded-full"
                  size="sm"
                  onclick={() =>
                    userSelectionDialog?.showDialog((selectedUser) => {
                      editedCollaborators = [...editedCollaborators, selectedUser];
                    })}
                >
                  <PlusIcon class="h-2 w-2" />
                </Button>
              {/await}
            </div>
            {#if checkRoles(user, [UserPermissions.Mods_InternalTags], project.gameName)}
              <Label for="internalTags">Is Featured</Label>
              <div class="flex flex-row items-center gap-2">
                {#await trpc.internal.admin.project.getFeaturedStatus.query({ id: project.id })}
                  <Spinner class="h-4 w-4" />
                {:then _isFeatured}
                  {let isFeatured = $state(_isFeatured)}
                  <Checkbox id="internalTags" bind:checked={isFeatured} />
                  <Button
                    variant="outline"
                    size="sm"
                    onclick={() => {
                      trpc.internal.admin.project.setFeaturedStatus.mutate({ id: project.id, isFeatured: isFeatured }).then(handleTrpcSuccessWithToast(m[`toasts.save.success`](), false)).catch(handleTrpcErrorWithToast(m[`toasts.save.error`]()));
                    }}
                  >
                    {m[`dialogs.save`]()}
                  </Button>
                {/await}
              </div>
            {/if}
          </div>
          <div>
            <Tabs.Root value="edit" class="w-full">
              <Tabs.List class="w-full border-b">
                <Tabs.Trigger value="edit">{m[`dialogs.edit`]()}</Tabs.Trigger>
                <Tabs.Trigger value="preview">{m[`dialogs.preview`]()}</Tabs.Trigger>
                <Button variant="outline" size="sm" class="ml-auto" onclick={fetchGithubReadme}>{m[`mods.createProject.fetchReadme`]()}</Button>
              </Tabs.List>
              <Tabs.Content value="edit">
                <Textarea class="mt-2 h-64 w-full" bind:value={editedDescription} />
                <p class="py-2 text-right text-base text-muted-foreground">{editedDescription.length} / 8192</p>
              </Tabs.Content>
              <Tabs.Content value="preview">
                <div class="rounded-md bg-card p-4">
                  <Markdown bind:markdown={editedDescription} />
                </div>
              </Tabs.Content>
            </Tabs.Root>
          </div>
        </div>
        <div class="flex justify-end gap-2">
          <Button variant="outline" onclick={() => (isEditing = false)} disabled={isSaving}>{m[`dialogs.cancel`]()}</Button>
          <Button
            disabled={!zProject
              .pick({
                name: true,
                summary: true,
                description: true,
                category: true,
                gitUrl: true
              })
              .safeParse({
                name: editedName,
                summary: editedSummary,
                description: editedDescription,
                category: editedCategory,
                gitUrl: editedGitUrl
              }).success ||
              editedAuthors.length === 0 ||
              isSaving}
            onclick={onSaveChangesEditing}
          >
            {#if isSaving}
              {m[`dialogs.saving`]()}
            {:else}
              {m[`dialogs.saveChanges`]()}
            {/if}
          </Button>
        </div>
      {:else if isTranslating}
        <div class="mx-2 flex flex-col gap-4">
          <div class="grid grid-cols-[1fr_6fr] gap-2">
            <Label for="language">{m[`mods.translation.language`]()}</Label>
            <div class="flex flex-row items-center gap-2">
              <Select.Root type="single" bind:value={translatingLanguage} onValueChange={() => getCurrentTranslation(false)}>
                <Select.Trigger class="w-full" id="language">
                  {availableLocales.find((l) => l.code == translatingLanguage)?.name || m[`mods.translation.language`]()}
                </Select.Trigger>
                <Select.Content class="w-full">
                  {#each availableLocales.filter((l) => l.backend) as locale}
                    <Select.Item value={locale.code}>{locale.name}</Select.Item>
                  {/each}
                </Select.Content>
              </Select.Root>
              <Button variant="outline" size="sm" onclick={() => getCurrentTranslation(true)}>{m[`dialogs.reload`]()}</Button>
            </div>
            <Label for="name">{m[`common.dataTable.name`]()}</Label>
            <div class="flex flex-row items-center gap-2">
              <Input id="name" bind:value={translationName} />
              <Button disabled={!translatingLanguage || translatingLanguage.trim() === "" || isSaving} onclick={() => onSaveChangesTranslating(`name`)}>
                {#if isSaving}
                  {m[`dialogs.saving`]()}
                {:else}
                  {m[`dialogs.save`]()}
                {/if}
              </Button>
            </div>
            <Label for="summary">{m[`common.dataTable.summary`]()}</Label>
            <div class="flex flex-row items-center gap-2">
              <Input id="summary" bind:value={translationSummary} />
              <Button disabled={!translatingLanguage || translatingLanguage.trim() === "" || isSaving} onclick={() => onSaveChangesTranslating(`summary`)}>
                {#if isSaving}
                  {m[`dialogs.saving`]()}
                {:else}
                  {m[`dialogs.save`]()}
                {/if}
              </Button>
            </div>
          </div>
          <div class="flex flex-col gap-2">
            <Tabs.Root value="edit" class="w-full">
              <Tabs.List class="w-full border-b">
                <Tabs.Trigger value="edit">{m[`dialogs.edit`]()}</Tabs.Trigger>
                <Tabs.Trigger value="preview">{m[`dialogs.preview`]()}</Tabs.Trigger>
                <Tabs.Trigger value="viewOriginal">{m[`mods.translation.viewOriginal`]()}</Tabs.Trigger>
                <Tabs.Trigger value="viewOriginalPreview">{m[`mods.translation.viewOriginalMarkdown`]()}</Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="edit">
                <Textarea class="mt-2 h-64 w-full" bind:value={translationDescription} />
                <p class="mt-2 text-right text-sm text-muted-foreground">{translationDescription.length} / 8192</p>
              </Tabs.Content>
              <Tabs.Content value="preview">
                <div class="rounded-md bg-card p-4">
                  <Markdown bind:markdown={translationDescription} />
                </div>
              </Tabs.Content>
              <Tabs.Content value="viewOriginal">
                <Textarea class="mt-2 h-64 w-full" readonly bind:value={project.description} />
              </Tabs.Content>
              <Tabs.Content value="viewOriginalPreview">
              <div class="rounded-md bg-card p-4">
                <Markdown markdown={project.description} />
              </div>
              </Tabs.Content>
            </Tabs.Root>
            <div class="flex flex-row justify-end gap-2">
              <Button
                variant="outline"
                onclick={() => {
                  refreshAll().then(() => {
                    isTranslating = false;
                    isSaving = false;
                  });
                }}
                disabled={isSaving}>{m[`dialogs.cancel`]()}</Button
              >
              <Button disabled={!translatingLanguage || translatingLanguage.trim() === "" || isSaving} onclick={() => onSaveChangesTranslating(`description`)}>
                {#if isSaving}
                  {m[`dialogs.saving`]()}
                {:else}
                  {m[`dialogs.save`]()} ({m[`common.dataTable.description`]()})
                {/if}
              </Button>
            </div>
          </div>
        </div>
      {:else}
        <Tabs.Root value={!getLocale().startsWith("en") && project.translation?.description ? "translation" : "original"}>
          {#if !getLocale().startsWith("en")}
            <Tabs.List class="mb-2">
              <Tabs.Trigger disabled={!project.translation?.description} value="translation">{availableLocales.find((l) => l.code == getLocale())?.name || getLocale()}</Tabs.Trigger>
              <Tabs.Trigger value="original">{m[`mods.translation.original`]()}</Tabs.Trigger>
            </Tabs.List>
          {/if}
          <Tabs.Content value="translation">
            <div class="rounded-md bg-card p-4">
              <Markdown markdown={project.translation?.description || ""} />
            </div>
          </Tabs.Content>
          <Tabs.Content value="original">
            <div class="rounded-md bg-card p-4">
              <Markdown markdown={project.description} />
            </div>
          </Tabs.Content>
        </Tabs.Root>
      {/if}
    </div>
  </div>
</div>

<ApprovalDialog bind:this={approvalDialog} />
<CodeDialog bind:this={codeDialog} />
<UserSelectionDialog bind:this={userSelectionDialog} />
<ReportDialog bind:this={reportDialog} />
