import { DietForm } from "../../../features/diet/diet-form";
import { readDietDescription } from "../../../features/diet/service";
import { requireUser } from "../../../lib/auth/require-user";

export default async function DietPage() {
  await requireUser();
  const description = await readDietDescription();
  return <>
    <header className="page-heading"><h1>Dijeta</h1></header>
    <DietForm description={description} />
  </>;
}
