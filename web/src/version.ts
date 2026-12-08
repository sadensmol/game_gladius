export const OFFLINE_VERSION = 'offline';

export async function fetchVersion(fetcher: typeof fetch): Promise<string> {
  try {
    const response = await fetcher('/version');
    if (!response.ok) {
      return OFFLINE_VERSION;
    }
    return (await response.text()).trim();
  } catch {
    return OFFLINE_VERSION;
  }
}
