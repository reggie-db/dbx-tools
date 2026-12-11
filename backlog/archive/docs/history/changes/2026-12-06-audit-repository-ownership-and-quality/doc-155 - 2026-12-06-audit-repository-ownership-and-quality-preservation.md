---
id: doc-155
title: 2026-12-06-audit-repository-ownership-and-quality - preservation
type: other
created_date: '2026-12-11T22:44:56Z'
updated_date: '2026-12-11T23:06:28Z'
---
> Imported supporting material for [TASK-11](../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Original Work Preservation

The audit began at f7ed7466915c33b9c68cc6e44e4d13e0a778c5fa with 36 modified tracked files, two untracked tunnel source/test files, and the untracked audit directory. The surviving original status and patch were captured before audit fixes.

A disposable Git index was populated from that revision and the original patch applied with git apply --cached. The live index and working tree were not changed. This reconstructs the original content for all 36 tracked dirty paths; SHA-256 values below were computed from the reconstructed blobs and current paths. Fourteen paths are byte-identical. The other 22 were reviewed owner updates or the documented tunnel adapter relocation. None was silently restored from HEAD.

The original untracked routes.ts and tunnel-proxy.test.ts are now tracked and have source/test review and release evidence. The original untracked-content fingerprint JSON was overwritten before it was committed. The surviving patch cannot reconstruct untracked bytes. Exact original-byte preservation for those two files and the original audit-directory bodies is therefore unprovable; this limitation is not replaced by a claim that their current existence proves preservation. Task 10.2 retains this historical evidence gap.

The follow-up started clean at a79444dc683f9d48046e890a6bcde9287ba05cf2. Its source edits, generated outputs and documentation were integrated and rereviewed with no unrelated dirty baseline to discard. The active sync watcher owns generated artifact updates. Live demo/tunnel processes were not killed or replaced by this audit follow-up.

| Original tracked dirty path                                | Original SHA-256                                                   | Current SHA-256                                                    | Disposition           |
| ---------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ | --------------------- |
| `AGENTS.md`                                                | `96940da9bee4b3ea2e4dbe5b438652c3bd6800cbe827dd61b3b2237159056f84` | `cdee273cbe6fa368c338825576146b005c04560e3102b15442a5b81cdbed34d0` | reviewed-owner-update |
| `docs/agent-skills/dbx-tools-reuse/SKILL.md`               | `4aa852fdcb23cf9ad99be405eab2e206ce55b652d6b6a3bee30d56ee9a4e7dd4` | `1ed3286fb7ac1144020960c4adc6d07517fc56e675f7a53709a60725db5cd25d` | reviewed-owner-update |
| `docs/scripts/generate-agent-skill.mjs`                    | `add5c0aabb2e304b4ea74852ddb1e91a7a06117c4f2814f4bbc144fc49cd57e2` | `27362af90bffdc95c8f7916bdf35e1dd70d748c00add8581541cafb653a1f988` | reviewed-owner-update |
| `packages/demo/client/src/pages/brand-generator.tsx`       | `fc967507bc29469df017ae23dea960b8c3efca53ce1b366f06c31761b54b9e4f` | `939e8eefdc681d2f8b22486be1954972ea9e5f22cb64bc2551e8e3fd16c7730e` | reviewed-owner-update |
| `packages/demo/client/src/pages/brand-package-preview.tsx` | `9c7ae62109088b11eee03650eb5e41858cb1d61cbf8af24a9b9da88926b8d674` | `03f048381518840ff7f981f10a502b604760c9b27966ace3098ea754d53a3b6d` | reviewed-owner-update |
| `packages/js/cli/dbx-tools/README.md`                      | `5cfb13cadd95beefcce944c80a4e0742faac8eac1132840d8d3b7dfefb93ef47` | `5cfb13cadd95beefcce944c80a4e0742faac8eac1132840d8d3b7dfefb93ef47` | unchanged             |
| `packages/js/cli/dbx-tools/index.tunnel.ts`                | `5d0160413031d7cac0e48f2eccf32777c96baa9160bf2c237f322b25f88bb19e` | `5d0160413031d7cac0e48f2eccf32777c96baa9160bf2c237f322b25f88bb19e` | unchanged             |
| `packages/js/cli/dbx-tools/src/tunnel/app.ts`              | `9f4314fffca525bb3429fc3f1e357a9b141aae270925247d79cd277da43b9c2e` | `9f4314fffca525bb3429fc3f1e357a9b141aae270925247d79cd277da43b9c2e` | unchanged             |
| `packages/js/cli/dbx-tools/src/tunnel/cli.ts`              | `66faaa86da5a0fbc8b1f983a5b9f22e4939395b731c695eaa57185175f49a3da` | `8ce7f6ab8ff7b7e8b7850df7996b6219d846a25575e4d049d31bea4778c8a40a` | reviewed-owner-update |
| `packages/js/cli/dbx-tools/src/tunnel/options.ts`          | `d995fd5baf73f38cf8a47bbaf01a3ccfa37d3090c6a9b6aab3ce79e3d6116cca` | `d995fd5baf73f38cf8a47bbaf01a3ccfa37d3090c6a9b6aab3ce79e3d6116cca` | unchanged             |
| `packages/js/cli/dbx-tools/src/tunnel/proxy.ts`            | `aea932ebf29b55c89ddc150de3b9860dd1988e15f852dbe94d249803af200d51` | `aea932ebf29b55c89ddc150de3b9860dd1988e15f852dbe94d249803af200d51` | unchanged             |
| `packages/js/cli/dbx-tools/src/tunnel/store.ts`            | `8c831cda73519734ec94ab564ab940d65b08945c7474049372303348af8302b7` | `8c831cda73519734ec94ab564ab940d65b08945c7474049372303348af8302b7` | unchanged             |
| `packages/js/cli/dbx-tools/test/tunnel-app.test.ts`        | `61a0e8803a634c0da78d32a6317eb115670c0dd2a3d71d442b3d2804bdc9fca1` | `61a0e8803a634c0da78d32a6317eb115670c0dd2a3d71d442b3d2804bdc9fca1` | unchanged             |
| `packages/js/cli/dbx-tools/test/tunnel-options.test.ts`    | `923a4990dd0d05b8755ddcce4b6ff0f31ba43101ea7a2460744c911bcd7cb94f` | `923a4990dd0d05b8755ddcce4b6ff0f31ba43101ea7a2460744c911bcd7cb94f` | unchanged             |
| `packages/js/cli/dbx-tools/test/tunnel-store.test.ts`      | `7e4d64d2a4203131cf400deaae738a66b7b9a19ef8307ea3698c1bfa880314f1` | `7e4d64d2a4203131cf400deaae738a66b7b9a19ef8307ea3698c1bfa880314f1` | unchanged             |
| `packages/js/node/appkit-generator/index.ts`               | `aa8e82ffd4064de87e05b07e72a030b5bb03b5b7471a63e78bd7f471a2d35258` | `e7e0ff596709089c05118e3020af67da3fe2a82c71c5c61e3ea4ef17ea50be34` | reviewed-owner-update |
| `packages/js/node/appkit-generator/src/artwork.ts`         | `e72c8c7b0cd3adcec3f32793d1165ac53d3ac051af24fcc8b675c9e4577eb9c3` | `6e0d073e6f43a1e545c9d6a69a0b53b8407ec345669427be22c93492d24512a5` | reviewed-owner-update |
| `packages/js/node/appkit-generator/src/images.ts`          | `449f4186a02808b9b728e0125ac96d709e72215ca299d2163b3d12ddf96a5430` | `09afaac5be2d978ca61347276e49d068cb229715172f68f27c1c0a35b7287032` | reviewed-owner-update |
| `packages/js/node/appkit-generator/src/plugin.ts`          | `595f14c728a9ee283a9033b273a73e38891a8104624aa3b1b7e0e3f9f97e03c2` | `595f14c728a9ee283a9033b273a73e38891a8104624aa3b1b7e0e3f9f97e03c2` | unchanged             |
| `packages/js/node/appkit-generator/test/artwork.test.ts`   | `efb1ed1c2a53d4101c26ba78e77826cc784742d0547bbeba4cf23133b0b5608e` | `6976ff23115bb98991836416d94f8c192bb82ede5dd7a86b7ae1a92a3ce59fe7` | reviewed-owner-update |
| `packages/js/node/appkit-generator/test/images.test.ts`    | `3914efbd518ce744d07f1813441e6d36dd49e93f7aaff5c4bdfce6de527585a4` | `902ea0ab6f5ac548c7b5e8c8b554994a70b3806d752d773b2addecfb8cc6b94b` | reviewed-owner-update |
| `packages/js/node/tunnel/index.ts`                         | `5ca796d9d1c3d7e82ec13d767a187e5f9084ca703fb0c5358cdef20c693df1a7` | `9e1ace646bee89d4f3107140ffe1d8f1ba5c95bb6e01e84def9a55e2af52b329` | reviewed-owner-update |
| `packages/js/node/tunnel/src/code-email.ts`                | `054a796e13612f8386059d61e229c43e56acb3151835e701e6c9c76ed5c403d3` | `054a796e13612f8386059d61e229c43e56acb3151835e701e6c9c76ed5c403d3` | unchanged             |
| `packages/js/node/tunnel/src/interceptor.ts`               | `fd1a4573712a6d283d893bca4015ddf18bd749db7a3fa42cccd118734ad45b85` | relocated/removed owner                                            | reviewed-owner-update |
| `packages/js/node/tunnel/src/plugin.ts`                    | `8cc417e6223dcdeff6d51bd022a50e0b5d5b0175e6da7df07e7789f75011a7ab` | relocated/removed owner                                            | reviewed-owner-update |
| `packages/js/node/tunnel/src/portr.ts`                     | `c56696789423f90c0bb8dfb19948709c1e7a5991c8d071f1cc898f6b640b6b3f` | `5cd4d31e4cb0ac122c0d788a682619467e11c4082832b613fac09540d5203fca` | reviewed-owner-update |
| `packages/js/node/tunnel/src/send-code.ts`                 | `ba44cc1298adc22799083962bd3ef231f419c20c1fde1297c7f9063c90d39169` | `cb1e8a292d409d84235468703bda615c2ca383dd3c2e182cb1a736f5fec59786` | reviewed-owner-update |
| `packages/js/node/tunnel/src/signing-key.ts`               | `10c136ed48632640e03b10f952c0bf6b44b187897c9bcefdd974dcfe4bf16e57` | `0aaf16be59465bec4dabf36079fc2553f2777cee34e0a101aef87f45792d7183` | reviewed-owner-update |
| `packages/js/node/tunnel/src/supervisor.ts`                | `1364c0ad86c8ec561be13c66f26e49e8de8d97cc0a552abbeb73c2a20f1a972c` | `1364c0ad86c8ec561be13c66f26e49e8de8d97cc0a552abbeb73c2a20f1a972c` | unchanged             |
| `packages/js/node/tunnel/test/gate.test.ts`                | `6c4a174e70f3e1e2a91a82343a1ba5f4e69bcb12985acaa1a6a2bff2d80570d1` | `79ed4544bb9237acef93fdcafdd13041caa285b3c26400a4c6f63c19c16eb908` | reviewed-owner-update |
| `packages/js/node/tunnel/test/interceptor.test.ts`         | `6527adceb73b1265dd58c49fb8a8b4402cd23f316cc004a140aedd10e80cac51` | relocated/removed owner                                            | reviewed-owner-update |
| `packages/js/node/tunnel/test/portr.test.ts`               | `5a43a9e15b0488c7f4e1a0e73581404ad89497f7210aed913b8fe2b1e918257b` | `cbd5d0a3eb9211a345dcaf23175050755f49865f96d9b9c6430e27beb35314f4` | reviewed-owner-update |
| `packages/js/node/tunnel/test/supervisor.test.ts`          | `5485c4e517abbb70a3fb00630bf03883f79a46204f75036d878b677c8cd18a7d` | `5485c4e517abbb70a3fb00630bf03883f79a46204f75036d878b677c8cd18a7d` | unchanged             |
| `packages/js/shared/generator/index.ts`                    | `a656f18dd0731303c88c95e020bc9410f4cffa7c4fb7a4e8306863837394c782` | `28c7549e8828b17fa9820f2bc42f90456262cb93dbf5463fbf523063ba256e25` | reviewed-owner-update |
| `packages/js/shared/generator/src/brand.ts`                | `c8e9c54387e34b503b6a4e1fde11d0447fa9fae4f44055d42bfd16f80a93cd5f` | `a46aa1c2db1358cc8606695f473b01405edef044a4edf502afad7f442f7d5859` | reviewed-owner-update |
| `packages/js/shared/generator/test/brand.test.ts`          | `acf7ee13aa99a26e0fca782018ac85e5d17bc17223e6280d03559ed554e432cb` | `acf7ee13aa99a26e0fca782018ac85e5d17bc17223e6280d03559ed554e432cb` | unchanged             |

Tunnel plugin/interceptor source and tests moved from the runtime package into the AppKit adapter under the authorized lockstep package split. Generated barrels and skill version values follow their generator. Generator/artwork/shared-brand/demo differences reflect reviewed owner integration rather than exclusion of pre-existing work. Hashes describe this audit follow-up before any later release bump.
