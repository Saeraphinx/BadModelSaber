<script lang="ts">
  import { PUBLIC_BASE_URL } from "$app/env/public";
  import { m } from "#lib/paraglide/messages.js";
  import { LinkedAssetLinkType } from "#lib/scripts/from_backend/DBExtras.ts";
  import { parseErrorMessage, trpc, handleTrpcSuccessWithToast, handleTrpcErrorWithToast } from "#lib/scripts/utils/api.ts";
  import { Button } from "#shadcn/components/ui/button";
  import * as Dialog from "#shadcn/components/ui/dialog";
  import Input from "#shadcn/components/ui/input/input.svelte";
  import { Label } from "#shadcn/components/ui/label";
  import * as Select from "#shadcn/components/ui/select";
  import { LoaderIcon } from "@lucide/svelte";
  import { toast } from "svelte-sonner";

  let assetId: number | undefined = $state();
  let visible = $state<boolean>(false);
  let showLoading = $state<boolean>(false);
  let idToLinkTo = $state<string>("");
  let selectedLinkType = $state<LinkedAssetLinkType>(LinkedAssetLinkType.Alternate);

  let linkTypes = [
    { value: LinkedAssetLinkType.AltFormat, label: m[`dialogs.linkAsset.linkTypes.altFormat.title`](), description: m[`dialogs.linkAsset.linkTypes.altFormat.description`]() },
    { value: LinkedAssetLinkType.Alternate, label: m[`dialogs.linkAsset.linkTypes.altDesign.title`](), description: m[`dialogs.linkAsset.linkTypes.altDesign.description`]() },
    { value: LinkedAssetLinkType.Newer, label: m[`dialogs.linkAsset.linkTypes.newerVersion.title`](), description: m[`dialogs.linkAsset.linkTypes.newerVersion.description`]() },
    { value: LinkedAssetLinkType.Older, label: m[`dialogs.linkAsset.linkTypes.olderVersion.title`](), description: m[`dialogs.linkAsset.linkTypes.olderVersion.description`]() }
  ];
  let selectedLinkTypeObj = $derived.by(() => {
    let found = linkTypes.find((lt) => lt.value === selectedLinkType);

    return found
      ? found
      : {
          value: undefined,
          label: m[`dialogs.linkAsset.selectLinkType`](),
          description: ``
        };
  });

  export function showDialog(id: number) {
    assetId = id;
    visible = true;
  }

  function handleSubmit() {
    console.log("Link Asset Submitted");
    let id = -1;
    if (!assetId || assetId <= 0) {
      console.error("Invalid asset ID, this is very bad:", assetId);
      toast.error(m[`toasts.error.generic`]());
      return;
    }
    if (idToLinkTo.startsWith("https://") || idToLinkTo.startsWith("http://")) {
      let parts = idToLinkTo.split("/");
      id = parseInt(parts[parts.length - 1], 10);
    } else {
      id = parseInt(idToLinkTo, 10);
    }
    if (isNaN(id) || id <= 0) {
      toast.error(m[`toasts.error.validation.title`](), { description: m[`toasts.error.validation.invalidUrl`]() });
      return;
    }
    showLoading = true;
    trpc.internal.updateThings.asset.addAssetLink
      .mutate({
        id: assetId,
        type: selectedLinkType,
        linkToId: id
      })
      .then(
        handleTrpcSuccessWithToast(m[`toasts.success.assetLink`](), false, () => {
          showLoading = false;
          visible = false;
        })
      )
      .catch(
        handleTrpcErrorWithToast(m[`toasts.save.error`](), () => {
          showLoading = false;
        })
      );
  }
</script>

<Dialog.Root bind:open={visible}>
  <Dialog.Content class="sm:max-w-[425px]">
    <Dialog.Header>
      <Dialog.Title>{m[`dialogs.linkAsset.title`]()}</Dialog.Title>
      <Dialog.Description>{m[`dialogs.linkAsset.description`]()}</Dialog.Description>
    </Dialog.Header>
    <div class="flex flex-col">
      <Select.Root type="single" bind:value={selectedLinkType}>
        <Label class="mb-2">{m[`dialogs.linkAsset.linkType`]()}</Label>
        <Select.Trigger class="w-full">{selectedLinkTypeObj.label}</Select.Trigger>
        <Select.Content>
          {#each linkTypes as item}
            <Select.Item value={item.value}>{item.label}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
      <span class="mx-1 mt-1 text-xs text-secondary-foreground/50">{selectedLinkTypeObj.description}</span>
      <div class="mt-4 flex flex-col">
        <Label class="mb-2">{m[`dialogs.linkAsset.assetUrl`]()}</Label>

        <Input bind:value={idToLinkTo} type="text" placeholder="{PUBLIC_BASE_URL}/asset/1234" class="w-full" />
      </div>
    </div>
    <Dialog.Footer>
      <div class="flex items-center justify-end">
        {#if showLoading}
          <LoaderIcon class="mr-2 animate-spin" />
        {/if}
        <Button type="submit" disabled={showLoading} onclick={handleSubmit}>{m[`dialogs.saveChanges`]()}</Button>
      </div>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
