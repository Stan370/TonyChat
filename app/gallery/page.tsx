import { redirect } from "next/navigation";

/** Alias route so /gallery opens the Interactive Gallery cleanly. */
export default function GalleryRedirectPage() {
  redirect("/usecases");
}
