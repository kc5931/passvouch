/**
 * User-facing copy must never match this pattern. API field
 * names and internal code may use technical terms, API messages and UI strings may not.
 */
export const BANNED_COPY_PATTERN =
  /\b(wallet|crypto|blockchain|on-?chain|chain|usdc|stablecoin|token|gas|smart contract|contract|transaction|tx|hash|nullifier|proof|zk|zero[- ]knowledge|dkim|signature|base sepolia|sepolia|testnet|mainnet|seed|private key|address|0x[0-9a-f]+|escrow)\b/i;

export function violatesCopyRule(text: string): boolean {
  return BANNED_COPY_PATTERN.test(text);
}
