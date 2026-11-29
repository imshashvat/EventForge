/**
 * Judge layout — auth guard for /judge/* routes.
 *
 * Requires a valid session. Role check (judging:score) is enforced at
 * the page level per event, since the judge may be assigned to specific
 * events only.
 */
import { redirect } from "next/navigation";
import { getSessionUser } from "@/core/auth";

interface Props {
  children: React.ReactNode;
}

export default async function JudgeLayout({ children }: Props) {
  const session = await getSessionUser();
  if (!session) redirect("/sign-in?next=/judge");
  return <>{children}</>;
}
