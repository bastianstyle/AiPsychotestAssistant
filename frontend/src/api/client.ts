export async function fetchLocalApi(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch (error: unknown) {
    if (error instanceof TypeError) {
      throw new Error(
        'Tidak dapat terhubung ke backend lokal. Jalankan backend mengikuti petunjuk di README.',
      )
    }
    throw error
  }
}
