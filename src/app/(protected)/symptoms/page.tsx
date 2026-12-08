import { requireUser } from "../../../lib/auth/require-user";
import { readSymptoms } from "../../../features/symptoms/service";
import { SymptomEntry } from "../../../features/symptoms/symptom-entry";

export default async function SymptomsPage() {
  await requireUser();
  const history = await readSymptoms();
  return <>
    <SymptomEntry history={history} />
  </>;
}
