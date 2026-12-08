<script lang="ts">
  import { UserPermissions, type UserApiV3 } from "#lib/scripts/from_backend/DBExtras.ts";
  import { getRoleData } from "#lib/scripts/utils/stylizer.js";
  import { Badge } from "#shadcn/components/ui/badge";
  import { cn } from "#shadcn/utils";
  import type { HTMLAttributes } from "svelte/elements";

  let {
    user,
    class: className,
    ...restProps
  }: {
    user: UserApiV3;
  } & HTMLAttributes<HTMLDivElement> = $props();
  const roleData = $derived.by(() => {
    return user.permissions.sitewide.map((r) => getRoleData(r));
  });
</script>

<div class={cn("flex flex-col rounded-md bg-card p-4", className)} {...restProps}>
  <div class="flex flex-row">
    <div class="flex min-h-full w-16 shrink-0 items-center">
      {#if user.permissions.sitewide.includes(UserPermissions.C_System) && user.id !== 999}
        <img src="/system_pfp.svg" alt={user.displayName} class="h-16 w-16 rounded-full" />
      {:else}
        <img src={user.avatarUrl} alt={user.displayName} class="h-16 w-16 rounded-full" />
      {/if}
    </div>
    <div class="ml-4 flex flex-col justify-center">
      <p class="pb-1 text-xl font-semibold">{user.displayName}</p>
      <div class="flex flex-row flex-wrap gap-1 wrap-normal">
        {#each roleData as role}
          {#if !role.hidden}
            <Badge class="mr-1 capitalize {role.textColor} {role.bgColor}">{role.text}</Badge>
          {/if}
        {/each}
      </div>
    </div>
  </div>
</div>
