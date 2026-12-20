<div align="center">
  <img src=".github/docs/passvouch.svg" width="64" height="64" alt="">
  <h1>PassVouch</h1>
  <p>Escrow for fans who buy and sell tickets directly.</p>
  <p><strong><a href="https://passvouch.kapui.me">Try the demo</a></strong> &nbsp; / &nbsp; <a href="contracts/src">Inspect the contracts</a></p>
</div>

I built PassVouch for two fans who agree on a price in a group chat. The seller can see the money in escrow before sending the ticket. The buyer can check the section, row and seat before the money is released.

<p align="center">
  <a href=".github/docs/01-link-ready.png"><img width="32%" src=".github/docs/01-link-ready.png" alt="Sam copies a link for seat 13 at 420 test dollars."></a>
  <a href=".github/docs/03-check-transfer.png"><img width="32%" src=".github/docs/03-check-transfer.png" alt="Bea checks section 108, row 26, seat 13 during the review period."></a>
  <a href=".github/docs/04-released.png"><img width="32%" src=".github/docs/04-released.png" alt="Sam receives 415.80 test dollars after the 1% fee."></a>
  <br>
  <sub>In the local simulator, Sam shares the listing, Bea checks seat 13 and Sam receives the payout.</sub>
</p>

## Try both sides of a sale

> [!IMPORTANT]
> The [public demo](https://passvouch.kapui.me) accepts only generated sample emails and uses TestUSD on Base Sepolia. TestUSD has no cash value. An unlisted swap is visible to anyone with the link.

Use separate browser windows for the buyer and seller. Choose a fictional email address and a different disposable password for each account.

1. **Seller.** Create an account and open **Sell**. Choose a sample receipt, check the assigned seat and set the ticket price. Leave **List publicly in Browse** off. Select **Create demo link**, then **Copy swap link**.
2. **Buyer.** Open the link in a private window and create a second account. Add demo funds at checkout and pay.
3. **Seller.** Open the sale in **My swaps** and choose **I sent the ticket**. This simulates the transfer.
4. **Buyer.** Check that the seat on the ticket matches the listing. Confirm and release payment, then choose **View receipt on BaseScan** to check the transfer on the blockchain.

**To try a refund**, repeat steps 1–3. As the seller, choose **Use sample acceptance email** and submit the sample. In the buyer window, choose **Report a wrong seat**, then **Try demo wrong-seat email**. The dispute transaction must succeed on Base Sepolia within one minute of the seller’s claim.

## Payout and refund on Base Sepolia

I used fixed seats to test both outcomes with the [original escrow](contracts/deployments/84532.json). The public demo assigns a random seat and uses a [separate staging escrow](https://sepolia.basescan.org/address/0xa8b3813b4a5a5ea9957b1677ca2ff316dd59cd6b).

| BaseScan receipt                                                                                             | Seat check                              | Where the TestUSD went                                                        |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ----------------------------------------------------------------------------- |
| [Payout](https://sepolia.basescan.org/tx/0xab823d6b130a9340d14c5e91ccef87a3835e6c97f5a0168e4586ade54f53eacc) | Seat 13 matched.                        | Of 420 TestUSD, 415.80 went to the seller and 4.20 to the fee recipient (1%). |
| [Refund](https://sepolia.basescan.org/tx/0xaad0f4d827cec9aca5b6c733572cbe92da1129bde227668642757ca51fba2862) | The email showed seat 21 instead of 14. | The buyer received a full refund of 350 TestUSD.                              |

A refund returns the payment, but the contract cannot transfer an accepted ticket back to the seller.

### What the server verifies

The server controls the private key for each test wallet. It uses the public key from its own demo key pair to verify each email’s DKIM signature, then signs an attestation about the ticket. The [contract](contracts/src/verifiers/AttestedDkimVerifier.sol) checks the attestation and relies on the server to read the email correctly.

The demo cannot establish ownership of a real ticket. I proposed using zero-knowledge proofs for Ticketmaster and AXS emails and settling payments on Base mainnet. Neither feature is live.

## Run the local simulator

Install [Bun](https://bun.sh), Node.js 24 or later and [Portless](https://github.com/vercel-labs/portless). The simulator runs without a wallet or a blockchain connection.

```sh
git clone https://github.com/kc5931/passvouch
cd passvouch
bun install --frozen-lockfile
bunx wrangler d1 migrations apply DB --local
bun run dev
```

At [passvouch.localhost](https://passvouch.localhost), open **Account** and switch between Sam and Bea to play both roles on the same machine. Use a fictional transfer address at checkout.

<details>
<summary><strong>Run the test suite</strong></summary>

Run these commands from the root directory. Vitest skips the local blockchain tests unless both Forge and Anvil are in `~/.foundry/bin`. With [Foundry](https://getfoundry.sh/) installed, fetch the contract libraries once before running Vitest.

```sh
git clone --depth 1 --branch v1.18.0 https://github.com/foundry-rs/forge-std contracts/lib/forge-std
git clone --depth 1 --branch v5.3.0 https://github.com/OpenZeppelin/openzeppelin-contracts contracts/lib/openzeppelin-contracts
```

```sh
bun run typecheck
bun run test
```

Run Forge in a clean environment. The [dry-run test](contracts/test/Deploy.t.sol) expects `deployments/84532.json` to be absent, so `bun run test:contracts` fails in a fresh checkout. This command leaves the tracked manifest in place.

```sh
(
  set -e
  mkdir -p .scratch
  suite=$(mktemp -d .scratch/forge.XXXXXXXX)
  cp -R contracts/src contracts/test contracts/script contracts/foundry.toml "$suite/"
  ln -s "$PWD/contracts/lib" "$suite/lib"
  mkdir "$suite/deployments"
  cd "$suite"
  "$HOME/.foundry/bin/forge" test
)
```

</details>
