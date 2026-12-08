<script lang="ts">
  import { type ThingRequestApiV3 } from "#lib/scripts/from_backend/DBExtras.ts";
  import { cn } from "#shadcn/utils";
  import { MessageSquareTextIcon } from "@lucide/svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { m } from "#lib/paraglide/messages.js";
  import { getRequestTypeString } from "#lib/scripts/utils/stylizer.ts";

  let {
    request,
    class: className
  }: {
    request: ThingRequestApiV3;
  } & HTMLAttributes<HTMLDivElement> = $props();
</script>

<div class={cn("rounded-md border p-4 shadow-sm transition-shadow hover:shadow-md", className)}>
  <a href={`/requests/${request.id}`} class="text-blue-600 hover:underline">
    <p>{getRequestTypeString(request.requestType)}: {request.refrencedThingName}</p>
  </a>
  <div class="relative">
    <a href="/users/{request.requesterId}" class="mt-1 text-sm text-gray-500">{m[`requests.createdBy`]({ name: request.requester?.displayName ?? `` })}</a>
    <p class="mt-1 text-sm text-gray-500">{m[`requests.createdAt`]({ date: new Date(request.createdAt).toLocaleDateString() })}</p>
    {#if request.requestType.includes("report")}
      <div class="absolute right-0 bottom-0 mt-2 flex items-center">
        <MessageSquareTextIcon class="text-gray-500" />
        <span class="ml-1 text-base text-gray-500">{request.messages.length}</span>
      </div>
    {/if}
  </div>
</div>
