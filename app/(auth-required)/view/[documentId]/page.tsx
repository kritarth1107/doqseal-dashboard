import { redirect } from "next/navigation";

type Props = {
  params: Promise<{ documentId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function ViewDocumentRedirectPage({ params, searchParams }: Props) {
  const { documentId } = await params;
  const query = await searchParams;
  
  const queryString = Object.entries(query)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => {
      if (Array.isArray(v)) {
        return v.map((val) => `${encodeURIComponent(k)}=${encodeURIComponent(val)}`).join("&");
      }
      return `${encodeURIComponent(k)}=${encodeURIComponent(v as string)}`;
    })
    .join("&");
  
  const destination = `/drive/view/${documentId}${queryString ? `?${queryString}` : ""}`;
  redirect(destination);
}
