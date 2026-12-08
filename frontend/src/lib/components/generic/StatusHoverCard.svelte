<script lang="ts">
  import { Status } from "#lib/scripts/from_backend/DBExtras.ts";
  import { getStatusString } from "#lib/scripts/utils/stylizer.ts";
  import { Badge } from "#shadcn/components/ui/badge";
  import * as ToolTip from "#shadcn/components/ui/tooltip";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "tailwind-variants";
  import { m } from "../../paraglide/messages";

  let {
    status,
    type,
    textSize = `base`,
    countdownDate = null,
    children = null,
    enableHover = true,
    isMuted = false
  }: {
    status: Status;
    type: "mod" | "asset";
    textSize?: "base" | `base-bold`;
    countdownDate?: Date | number | string | null;
    children?: any;
    enableHover?: boolean;
    isMuted?: boolean;
  } = $props();

  let style = $derived.by(() => {
    switch (status) {
      case Status.Public:
      case Status.Verified:
        return "border-green-600 text-green-200";
      case Status.Unverified:
        return "border-yellow-600 text-yellow-200";
      case Status.Queue:
      case Status.Testing:
      case Status.NonDefault_Testing:
        return "border-orange-600 text-orange-200";
      case Status.Private:
        return "border-blue-600 text-blue-200";
      default:
        return "border-red-600 text-red-200";
    }
  });

  let titleString = $derived.by(() => {
    if (type === "asset") {
      switch (status) {
        case Status.Verified:
          return m[`assets.statusHover.verified.title`]();
        case Status.Unverified:
          return m[`assets.statusHover.unverified.title`]();
        case Status.Queue:
          return m[`mods.statusHover.queue.title`]();
        case Status.Testing:
          return m[`assets.statusHover.queue.title`]();
        case Status.Private:
          return m[`assets.statusHover.private.title`]();
        case Status.Removed:
          return m[`assets.statusHover.removed.title`]();
        default:
          return "";
      }
    } else {
      switch (status) {
        case Status.Verified:
          return m[`mods.statusHover.verified.title`]();
        case Status.Unverified:
          return m[`mods.statusHover.unverified.title`]();
        case Status.Queue:
          return m[`mods.statusHover.queue.title`]();
        case Status.Testing:
          return m[`mods.statusHover.testing.title`]();
        case Status.Private:
          return m[`mods.statusHover.private.title`]();
        case Status.Removed:
          return m[`mods.statusHover.removed.title`]();
        default:
          return "";
      }
    }
  });
  let descriptionString = $derived.by(() => {
    if (type === "asset") {
      switch (status) {
        case Status.Verified:
          return m[`assets.statusHover.verified.description`]();
        case Status.Unverified:
          return m[`assets.statusHover.unverified.description`]();
        case Status.Queue:
        case Status.Testing:
          return m[`assets.statusHover.queue.description`]();
        case Status.Private:
          return m[`assets.statusHover.private.description`]();
        case Status.Removed:
          return m[`assets.statusHover.removed.description`]();
        default:
          return "";
      }
    } else {
      switch (status) {
        case Status.Verified:
          return m[`mods.statusHover.verified.description`]();
        case Status.Unverified:
          return m[`mods.statusHover.unverified.description`]();
        case Status.Queue:
          return m[`mods.statusHover.queue.description`]();
        case Status.Testing:
          return m[`mods.statusHover.testing.description`]();
        case Status.Private:
          return m[`mods.statusHover.private.description`]();
        case Status.Removed:
          return m[`mods.statusHover.removed.description`]();
        default:
          return "";
      }
    }
  });

  // relative time left until the countdown date string, in days then hours then minutes then seconds but only showing highest value
  let timeLeft = $derived.by(() => {
    if (countdownDate) {
      const diff = Math.max(0, Math.floor((new Date(countdownDate).getTime() - Date.now()) / 1000));
      if (diff >= 86400) return m[`common.time.days`]({ count: Math.floor(diff / 86400) });
      if (diff >= 3600) return m[`common.time.hours`]({ count: Math.floor(diff / 3600) });
      if (diff >= 60) return m[`common.time.minutes`]({ count: Math.floor(diff / 60) });
      if (diff > 0) return m[`common.time.seconds`]({ count: diff });
    }
    return 0;
  });
</script>

{#snippet badge()}
  <Badge variant="outline" class="capitalize {style} {isMuted ? `opacity-50` : ``}">
    <p class={textSize == `base-bold` ? `text-base` : `text-xs`}>{getStatusString(status)}</p>
    {#if countdownDate && timeLeft !== 0}
      <!-- Countdown timer-->
      <p title={new Date(countdownDate).toISOString()}>({timeLeft})</p>
    {/if}
  </Badge>
{/snippet}

{#if enableHover}
  <ToolTip.Root>
    <ToolTip.Trigger>
      {#if children}
        {@render children()}
      {:else}
        {@render badge()}
      {/if}
    </ToolTip.Trigger>
    <ToolTip.Content class="flex w-64 flex-col p-4">
      <p class="text-base font-semibold">{@html titleString}</p>
      <p class="text-xs text-gray-500">{@html descriptionString}</p>
    </ToolTip.Content>
  </ToolTip.Root>
{:else}
  {@render badge()}
{/if}
