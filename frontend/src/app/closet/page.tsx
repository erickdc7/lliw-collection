import { redirect } from "next/navigation";

// El closet virtual ahora es parte del Probador virtual.
export default function ClosetPage() {
  redirect("/probador");
}
