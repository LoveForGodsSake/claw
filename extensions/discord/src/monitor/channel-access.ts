export function resolveDiscordChannelNameSafe(channel: unknown): string | undefined {
  if (!channel || typeof channel !== "object" || !("name" in channel)) {
    return undefined;
  }
  try {
    const name = (channel as { name?: unknown }).name;
    return typeof name === "string" ? name : undefined;
  } catch {
    return undefined;
  }
}
