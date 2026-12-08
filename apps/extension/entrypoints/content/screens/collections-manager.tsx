import { useCollectionStore } from "@/lib/stores/collection-store";
import { Loader } from "@repo/ui/icons";
import { GreetingHeader } from "@/components/collection-screen/greeting-header";
import { CollectionList } from "@/components/collection-screen/collection-list";

export default () => {
  const { isLoading, error } = useCollectionStore();

  return (
    <div className="flex flex-col min-w-0 w-full">
      <GreetingHeader />
      {isLoading ? (
        <div className="flex items-center justify-center py-10">
          <Loader className="size-4 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <div className="px-4 py-6 text-xs text-destructive">
          <p>Error loading collections: {error}</p>
        </div>
      ) : (
        <CollectionList />
      )}
    </div>
  );
};
