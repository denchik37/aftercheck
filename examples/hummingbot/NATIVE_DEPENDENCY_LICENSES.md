# Optional native runtime dependency license review

Reviewed 6 December 2026 from the actual installed, pinned distributions. The [machine inventory](native-dependencies.json) remains an observation of package metadata; its four `UNKNOWN` entries mean that no machine-readable license field/classifier was present. They do not mean that license files were absent.

The following installed license files were read directly during publication review:

| Distribution | Version | Observed license text | Distribution-relative file | SHA-256 |
| --- | --- | --- | --- | --- |
| commlib-py | 0.11.5 | MIT | `commlib_py-0.11.5.dist-info/LICENSE` | `0624324aedde08b32d242e6e21cebc7527767b0bf9aa8bb014b7d6eed4a626e1` |
| commlib-py | 0.11.5 | MIT | `commlib_py-0.11.5.dist-info/LICENSE.txt` | `0624324aedde08b32d242e6e21cebc7527767b0bf9aa8bb014b7d6eed4a626e1` |
| pandas-ta | 0.4.71b0 | MIT | `pandas_ta-0.4.71b0.dist-info/licenses/LICENSE` | `d30ea18da853c0dc036c056f402bc865c90d12ca253f7c6af180fb995dfd075e` |
| pytoniq-core-fork | 0.1.48 | MIT | `pytoniq_core_fork-0.1.48.dist-info/licenses/LICENSE` | `3a133436a33ce93489e0084c5236a06229aefbc3d1b64fc276e5538243abe1cd` |
| TA-Lib | 0.8.4 | BSD-2-Clause | `ta_lib-0.8.4.dist-info/licenses/LICENSE` | `78dbb65a3526ca5cf3c9eb8a0648d6293651ca40f6d414a626b45ef2406ae5d0` |

The recorded MIT files contain the copyright, permission, notice-retention and warranty clauses. The recorded TA-Lib file contains the BSD two-clause source/binary redistribution conditions and disclaimer. Original notices stay in their installed distributions.

The repository ships version pins, the inventory and the integration/build code. It does not redistribute this optional Python environment, dependency wheels or compiled Hummingbot binaries. The retained Gateway and strategy sources keep their separately recorded Apache-2.0 notices. A future binary/runtime distribution must carry the applicable dependency notices and review its own distribution scope; this local qualification does not make a blanket license-compliance claim.
