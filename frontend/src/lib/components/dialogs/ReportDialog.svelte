<script lang="ts">
  import { m } from "#lib/paraglide/messages.js";
  import { parseErrorMessage, trpc, handleTrpcSuccessWithToast, handleTrpcErrorWithToast } from "#lib/scripts/utils/api.ts";
  import { Button } from "#shadcn/components/ui/button";
  import * as Dialog from "#shadcn/components/ui/dialog";
  import { Textarea } from "#shadcn/components/ui/textarea";
  import { toast } from "svelte-sonner";

  let reason = $state<string>("");
  let name = $state<string>("");
  let id = $state<number>(0);
  let visible = $state<boolean>(false);
  let type = $state<`project` | `version` | `user` | `asset`>(`asset`);

  export function showDialog(p_id: number, p_name: string, p_type: `project` | `version` | `user` | `asset`) {
    type = p_type;
    reason = "";
    id = p_id;
    name = p_name;
    visible = true;
  }

  function handleSubmit() {
    console.log(`Reporting thing ${id} with reason: ${reason}`);
    let res = trpc.internal.requests.reportThing
      .mutate({
        thingId: id,
        thingType: type,
        reason: reason
      })
      .then(
        handleTrpcSuccessWithToast(m[`toasts.success.reportSubmitted`](), false, () => {
          visible = false;
        })
      )
      .catch(handleTrpcErrorWithToast(m[`toasts.save.error`]()));
  }
</script>

<Dialog.Root bind:open={visible}>
  <Dialog.Content class="sm:max-w-[425px]">
    <Dialog.Header>
      <Dialog.Title>{m[`dialogs.report.title`]({ name })}</Dialog.Title>
      <Dialog.Description>{m[`dialogs.report.description`]()}</Dialog.Description>
    </Dialog.Header>
    <div class="flex flex-row">
      <Textarea bind:value={reason} placeholder={m[`dialogs.report.reasonPlaceholder`]()} />
    </div>
    <Dialog.Footer>
      <Button variant="ghost" onclick={() => (visible = false)}>{m[`dialogs.cancel`]()}</Button>
      <Button type="submit" onclick={handleSubmit}>{m[`dialogs.submit`]()}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
