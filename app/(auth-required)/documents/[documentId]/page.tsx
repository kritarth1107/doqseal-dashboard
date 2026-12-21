import { redirect } from "next/navigation";

type Props = {
  params: Promise<{ documentId: string }>;
};

/** Old /documents/:id links → /drive/view/:id */
export default async function DocumentsIdRedirect({ params }: Props) {
  const { documentId } = await params;
  if (!documentId) redirect("/drive");
  redirect(`/drive/view/${documentId}`);
}
