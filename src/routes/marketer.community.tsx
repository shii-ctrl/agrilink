import { createFileRoute } from "@tanstack/react-router";

import { CommunityWorkspace } from "@/features/messaging/components/community-workspace";
import { MarketerLayout, MarketerPageHeader } from "@/components/workspaces/marketer-layout";

export const Route = createFileRoute("/marketer/community")({
  head: () => ({ meta: [{ title: "Community — Marketer | AgriLink" }] }),
  component: MarketerCommunityPage,
});

function MarketerCommunityPage() {
  return (
    <MarketerLayout>
      <MarketerPageHeader
        title="Community"
        description="Updates and discussions from the AgriLink community."
      />
      <main className="mx-auto w-full max-w-4xl px-3 py-4 sm:px-4 sm:py-6 md:px-8 md:py-8">
        <CommunityWorkspace
          postTitle="Share an operational update"
          placeholder="What is happening in the marketplace today?"
        />
      </main>
    </MarketerLayout>
  );
}
