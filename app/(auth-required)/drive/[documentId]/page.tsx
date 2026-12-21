import { redirect } from "next/navigation";

type Props = {
  params: Promise<{ documentId: string }>;
};

/** /drive/:id → /drive/view/:id */
export default async function DriveDocumentRedirect({ params }: Props) {
  const { documentId } = await params;
  if (!documentId) redirect("/drive");
  redirect(`/drive/view/${documentId}`);
}
