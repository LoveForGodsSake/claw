import type {
  ProviderAuthContext,
  ProviderAuthMethod,
  ProviderAuthMethodNonInteractiveContext,
  ProviderAuthResult,
} from "openclaw/plugin-sdk/core";
import { definePluginEntry, type OpenClawPluginApi } from "openclaw/plugin-sdk/plugin-entry";
import { createProviderApiKeyAuthMethod } from "openclaw/plugin-sdk/provider-auth";
import { NON_ENV_SECRETREF_MARKER } from "openclaw/plugin-sdk/provider-auth-runtime";
import type { ProviderCatalogContext } from "openclaw/plugin-sdk/provider-catalog-shared";
import type { OpenClawConfig } from "openclaw/plugin-sdk/provider-onboard";
import {
  createDeepInfraSystemCacheWrapper,
  createDeepInfraWrapper,
  isProxyReasoningUnsupported,
} from "openclaw/plugin-sdk/provider-stream";
import { applyDeepInfraConfig } from "./onboard.js";
import { buildDeepInfraProviderWithDiscovery } from "./provider-catalog.js";
import { resolveDeepInfraDefaultModelRef } from "./provider-models.js";

const PROVIDER_ID = "deepinfra";
const AUTH_METHOD_ID = "api-key";
const AUTH_LABEL = "DeepInfra API key";
const AUTH_HINT = "Unified API for open source models";

const DEEPINFRA_CACHE_TTL_MODEL_PREFIXES = [
  "anthropic/",
  "moonshot/",
  "moonshotai/",
  "zai/",
  "zai-org/",
] as const;

async function runCatalog(ctx: ProviderCatalogContext) {
  const apiKey = ctx.resolveProviderApiKey(PROVIDER_ID).apiKey;
  const provider = await buildDeepInfraProviderWithDiscovery();
  // DeepInfra's /models endpoint is unauthenticated, so discovery populates
  // the catalog even without a real key. The upstream ModelRegistry still
  // requires an apiKey field; fall back to the shared non-secret marker so
  // runtime auth resolution surfaces a clean missing-credentials error
  // instead of sending a fake bearer token.
  return {
    provider: {
      ...provider,
      apiKey: apiKey || NON_ENV_SECRETREF_MARKER,
    },
  };
}

function buildApiKeyAuthMethod(defaultModelRef: string): ProviderAuthMethod {
  return createProviderApiKeyAuthMethod({
    methodId: AUTH_METHOD_ID,
    label: AUTH_LABEL,
    hint: AUTH_HINT,
    optionKey: "deepinfraApiKey",
    flagName: "--deepinfra-api-key",
    envVar: "DEEPINFRA_API_KEY",
    promptMessage: "Enter DeepInfra API key",
    defaultModel: defaultModelRef,
    providerId: PROVIDER_ID,
    expectedProviders: [PROVIDER_ID],
    applyConfig: (cfg: OpenClawConfig) => applyDeepInfraConfig(cfg, defaultModelRef),
    wizard: {
      choiceId: "deepinfra-api-key",
      choiceLabel: AUTH_LABEL,
      choiceHint: AUTH_HINT,
      groupId: PROVIDER_ID,
      groupLabel: "DeepInfra",
      groupHint: AUTH_HINT,
      methodId: AUTH_METHOD_ID,
    },
  });
}

// The default model ref is resolved dynamically from the discovered catalog so
// onboarding never commits to a model the runtime registry won't serve. If the
// preferred default is missing from /models (deprecation, region filtering,
// curated list change), fall back to the first discovered model instead.
const deepInfraAuthMethod: ProviderAuthMethod = {
  id: AUTH_METHOD_ID,
  label: AUTH_LABEL,
  hint: AUTH_HINT,
  kind: "api_key",
  wizard: {
    choiceId: "deepinfra-api-key",
    choiceLabel: AUTH_LABEL,
    choiceHint: AUTH_HINT,
    groupId: PROVIDER_ID,
    groupLabel: "DeepInfra",
    groupHint: AUTH_HINT,
    methodId: AUTH_METHOD_ID,
  },
  run: async (ctx: ProviderAuthContext): Promise<ProviderAuthResult> => {
    const ref = await resolveDeepInfraDefaultModelRef();
    return buildApiKeyAuthMethod(ref).run(ctx);
  },
  runNonInteractive: async (
    ctx: ProviderAuthMethodNonInteractiveContext,
  ): Promise<OpenClawConfig | null> => {
    const method = buildApiKeyAuthMethod(await resolveDeepInfraDefaultModelRef());
    return method.runNonInteractive ? method.runNonInteractive(ctx) : null;
  },
};

export default definePluginEntry({
  id: PROVIDER_ID,
  name: "DeepInfra Provider",
  description: "Bundled DeepInfra provider plugin",
  register(api: OpenClawPluginApi) {
    api.registerProvider({
      id: PROVIDER_ID,
      label: "DeepInfra",
      docsPath: "/providers/deepinfra",
      auth: [deepInfraAuthMethod],
      catalog: {
        order: "simple",
        run: runCatalog,
        preserveDiscoveryOrder: true,
      },
      capabilities: {
        openAiCompatTurnValidation: false,
        geminiThoughtSignatureSanitization: true,
        geminiThoughtSignatureModelHints: ["gemini"],
        dropThinkingBlockModelHints: ["claude"],
      },
      wrapStreamFn: (ctx) => {
        const thinkingLevel = isProxyReasoningUnsupported(ctx.modelId)
          ? undefined
          : ctx.thinkingLevel;
        let streamFn = createDeepInfraWrapper(ctx.streamFn, thinkingLevel);
        streamFn = createDeepInfraSystemCacheWrapper(streamFn);
        return streamFn;
      },
      isCacheTtlEligible: (ctx) =>
        DEEPINFRA_CACHE_TTL_MODEL_PREFIXES.some((p) => ctx.modelId.startsWith(p)),
    });
  },
});
