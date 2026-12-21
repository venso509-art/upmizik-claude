import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// upmizik.com/@non → paj atis la (next.config.mjs rewrite /@:handle vin /h/:handle)
export default async function HandlePage(props: { params: Promise<{ handle: string }> }) {
  const params = await props.params;
  const handle = decodeURIComponent(params.handle).toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$/.test(handle)) notFound();
  const { data: id } = await (await createClient()).rpc("artist_by_handle", { p_handle: handle });
  if (!id) notFound();
  redirect(`/atis/${id}`);
}
