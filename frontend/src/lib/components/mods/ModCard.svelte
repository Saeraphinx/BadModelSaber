<script lang="ts">
  import { m } from "#lib/paraglide/messages.js";
  import type { ProjectApiV3, VersionApiV3 } from "#lib/scripts/from_backend/DBExtras.ts";
  import { getProjectThumbnailUrl, getVersionDownloadUrl } from "#lib/scripts/utils/api.ts";
  import Button from "#shadcn/components/ui/button/button.svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import DownloadButton from "../generic/DownloadButton.svelte";
  import { cn } from "#shadcn/utils";
  import UserBadge from "../users/UserBadge.svelte";
  import StatusHoverCard from "../generic/StatusHoverCard.svelte";

  const {
    project,
    version,
    gameDisplayName,
    class: className,
    ...restProps
  }: {
    project: ProjectApiV3;
    version?: VersionApiV3;
    gameDisplayName?: string;
  } & HTMLAttributes<HTMLDivElement> = $props();
</script>

<div class={cn("flex h-64 w-84 flex-col gap-2 rounded-md bg-card p-4", className)} {...restProps}>
  <div class="flex flex-row items-center gap-2">
    <div class="flex flex-col items-center gap-1">
      <img class="h-16 w-16 rounded-md" alt="icon for {project.name}" src={getProjectThumbnailUrl(project)} />
      <StatusHoverCard status={version?.status || project.status} type="mod" />
    </div>
    <div class="flex flex-col gap-1">
      <span class="flex flex-row items-end gap-1">
        <a href="/mods/{project.id}" class="flex max-w-64 flex-row flex-wrap items-end gap-1" title={project.name} aria-hidden="true">
          <p class="overflow-hidden text-lg/tight text-ellipsis whitespace-nowrap">{project.name}</p>
          {#if version}
            <p class="text-xs/normal text-muted-foreground">v{version.semver}</p>
          {/if}
        </a>
      </span>
      <span class="flex flex-row gap-1">
        {#each project.authors as author}
          <!-- <a href="/users/{author.id}" class="text-sm text-gray-500 hover:underline">{author.displayName}</a> -->
          <UserBadge small={true} user={author} />
        {/each}
      </span>
      {#if version}
        <span class="flex flex-row items-center gap-1">
          <p class="pb-1 text-xs text-muted-foreground">{project.category} | {gameDisplayName} {version.supportedGameVersions[0].version}</p>
        </span>
      {/if}
    </div>
  </div>
  <div class="flex flex-1 flex-col justify-between">
    <p class="line-clamp-3 text-base">{project.summary}</p>
    <div class="mt-2 grid grid-cols-2 gap-2">
      <Button variant="secondary" href="/mods/{project.id}" class="">{m[`common.buttons.viewDetails`]()}</Button>
      {#if version}
        <DownloadButton variant="outline" downloadType="mod" status={version.status} href={getVersionDownloadUrl(version)} class="">{m[`common.buttons.download`]()}</DownloadButton>
      {:else}
        <Button variant="outline" disabled class="">{m[`common.buttons.download`]()}</Button>
      {/if}
    </div>
  </div>
</div>
