import type { AiProvider, Model } from "@repo/server/models";

export type ProviderGroup = {
  provider: AiProvider;
  /** Whether the user has a stored key for this provider. */
  hasKey: boolean;
  models: Model[];
};

/**
 * Groups catalogue models by provider for the model picker. Providers the
 * user has a key for come first; otherwise catalogue order is kept.
 */
export function groupModelsByProvider(
  models: readonly Model[],
  keyedProviders: ReadonlySet<string>,
): ProviderGroup[] {
  const groups = new Map<AiProvider, ProviderGroup>();
  for (const model of models) {
    const group = groups.get(model.provider);
    if (group) {
      group.models.push(model);
    } else {
      groups.set(model.provider, {
        provider: model.provider,
        hasKey: keyedProviders.has(model.provider),
        models: [model],
      });
    }
  }
  const all = [...groups.values()];
  return [...all.filter((g) => g.hasKey), ...all.filter((g) => !g.hasKey)];
}

/** The provider the picker opens on: the selected model's, else the first. */
export function initialProvider(
  groups: readonly ProviderGroup[],
  selectedModelId: string,
): AiProvider | undefined {
  const selected = groups.find((g) =>
    g.models.some((m) => m.id === selectedModelId),
  );
  return (selected ?? groups[0])?.provider;
}
