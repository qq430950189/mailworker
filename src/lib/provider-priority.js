export function sortProvidersByPriority(providers, config, breakerStates = {}) {
  return [...providers]
    .map(provider => {
      const name = provider.name;
      const priority =
        config?.strategy?.priorities?.[name] ??
        provider.defaultPriority ??
        100;

      const breaker = breakerStates[name] || {};
      const penalty = breaker.open ? 10000 : 0;

      return {
        provider,
        score: priority + penalty
      };
    })
    .sort((a, b) => a.score - b.score)
    .map(item => item.provider);
}
