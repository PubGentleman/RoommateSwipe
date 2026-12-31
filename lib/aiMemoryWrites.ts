// Client writes to user_ai_memory are paused until the Pi profile work ships with its own approval.
export async function skipUserAIMemoryWrite(): Promise<{ success: true }> {
  return { success: true };
}
