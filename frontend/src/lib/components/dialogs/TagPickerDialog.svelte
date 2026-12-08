<script lang="ts">
  import { AssetFileFormat, type Tags } from "#lib/scripts/from_backend/DBExtras.ts";
  import { getAllTagsData } from "#lib/scripts/utils/tags.ts";
  import { Button } from "#shadcn/components/ui/button";
  import Separator from "#shadcn/components/ui/separator/separator.svelte";
  import { MinusIcon, PlusIcon } from "@lucide/svelte";
  import TagBadge from "../assets/TagBadge.svelte";
  import type { ClassValue } from "svelte/elements";
  import * as Dialog from "#shadcn/components/ui/dialog";
  import { ScrollArea } from "#shadcn/components/ui/scroll-area";
  import { m } from "#lib/paraglide/messages.js";

  let {
    type = AssetFileFormat.Note_Bloq,
    showInternalTags = false,
    selectedTags = $bindable([] as Tags[]),
    open = $bindable(false),
    class: className = ""
  }: {
    type: AssetFileFormat;
    showInternalTags?: boolean;
    selectedTags: Tags[];
    open: boolean;
    class?: ClassValue;
  } = $props();

  // svelte-ignore state_referenced_locally
  let allTags = getAllTagsData(type, showInternalTags);
  let filteredTags = $derived.by(() => {
    let tags: Map<string, Tags[]> = new Map();
    allTags.forEach(({ tag, data }) => {
      if (data.disabled) return;
      let existingArray = tags.get(data.category) || [];
      if (!existingArray.includes(tag)) {
        existingArray.push(tag);
      }
      tags.set(data.category, existingArray);
    });
    return tags;
  });
  let typeCount = $derived.by(() => {
    let count = 0;
    let typeSpecificTags = allTags.filter(({ data }) => data.category === m[`enums.tagCategories.typeSpecific`]()).map(({ tag }) => tag);
    selectedTags.forEach((tag) => {
      if (typeSpecificTags.includes(tag)) count++;
    });
    return count;
  });
</script>

<Dialog.Root bind:open>
  <Dialog.Content class={className}>
    <Dialog.Header>
      <Dialog.Title class="text-lg font-semibold">{m[`assets.tagSelector`]()}</Dialog.Title>
    </Dialog.Header>
    <ScrollArea class="max-h-[70vh]">
      <div class="flex flex-wrap gap-2">
        {#each selectedTags as tag}
          <button
            onclick={() => {
              selectedTags = selectedTags.filter((t) => t !== tag);
            }}
          >
            <TagBadge {tag} class="hover:bg-gray-600">
              <MinusIcon />
            </TagBadge>
          </button>
        {:else}
          <span class="text-muted-foreground">{m[`common.dataTable.noTags`]()}</span>
        {/each}
      </div>
      <Separator class="my-2" />
      {#each Array.from(filteredTags.entries()) as [category, tags]}
        <div class="mb-4">
          <div class="align-center mb-2 flex flex-row items-center">
            <p class="text-sm font-semibold">{category}</p>
            {#if category === m[`enums.tagCategories.typeSpecific`]()}
              <span class="ml-2 text-xs text-gray-500">{m[`assets.typeSpecificCount`]({ count: typeCount })}</span>
            {/if}
          </div>
          <div class="flex flex-wrap gap-2">
            {#each tags as tag}
              <button
                onclick={() => {
                  if (selectedTags.includes(tag)) {
                    selectedTags = selectedTags.filter((t) => t !== tag);
                  } else {
                    if (category === m[`enums.tagCategories.typeSpecific`]() && typeCount >= 1 && !selectedTags.includes(tag)) {
                      // remove all other type-specific tags
                      selectedTags = selectedTags.filter((t) => !filteredTags.get(m[`enums.tagCategories.typeSpecific`]())?.includes(t));
                    }
                    selectedTags = [...selectedTags, tag];
                  }
                }}
              >
                <TagBadge class="hover:bg-gray-600" {tag}>
                  {#if !selectedTags.includes(tag)}
                    <PlusIcon />
                  {:else}
                    <MinusIcon />
                  {/if}
                </TagBadge>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </ScrollArea>
    <Dialog.Footer>
      <Button variant="secondary" class="w-full" onclick={() => (open = false)}>{m[`dialogs.close`]()}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
