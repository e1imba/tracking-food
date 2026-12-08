import { CatalogView } from "../../../features/foods/catalog-view";
import { readFoodCatalog } from "../../../features/foods/service";
import { requireUser } from "../../../lib/auth/require-user";

export default async function FoodsPage() {
  await requireUser();
  const { catalog, groups } = await readFoodCatalog();
  return <>
    <CatalogView catalog={catalog} groups={groups} />
  </>;
}
