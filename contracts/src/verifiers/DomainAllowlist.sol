// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IZkEmailVerifierErrors, Provider} from "../IZkEmailVerifier.sol";

/// @notice Owner-managed map of allowlisted DKIM signing domains to ticket providers (spec §2.2).
abstract contract DomainAllowlist is Ownable2Step, IZkEmailVerifierErrors {
    uint256 internal constant BASE_MAINNET = 8453;

    event DomainProviderSet(bytes32 indexed domainHash, string domain, Provider provider);

    mapping(bytes32 domainHash => Provider) public providerOf;

    /// @notice Allowlists `domain` for `provider`. `Provider.None` removes the domain.
    function setDomainProvider(string calldata domain, Provider provider) external onlyOwner {
        _requireProviderAllowed(provider);
        bytes32 domainHash = keccak256(bytes(domain));
        providerOf[domainHash] = provider;
        emit DomainProviderSet(domainHash, domain, provider);
    }

    function _requireProviderAllowed(Provider provider) internal view {
        if (provider == Provider.Demo && block.chainid == BASE_MAINNET) revert ProviderNotAllowedOnChain(provider);
    }

    /// @dev Reverts `UnknownDkimDomain` unless `domain` is allowlisted for exactly `provider`.
    function _requireDomainForProvider(string memory domain, Provider provider) internal view {
        Provider allowed = providerOf[keccak256(bytes(domain))];
        if (allowed == Provider.None || allowed != provider) revert UnknownDkimDomain(domain);
    }
}
