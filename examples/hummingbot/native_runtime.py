"""Optional genuine native Hummingbot runtime, with a financial connector adapter.

No upstream strategy method, base class, configuration class, event registration
or asynchronous utility is replaced. This adapter does not start the interactive
client, a real exchange connector, telemetry, wallet access or a strategy server.
"""
from __future__ import annotations

import dataclasses
import hashlib
import importlib
import importlib.metadata
import logging
from pathlib import Path
import subprocess
import sys

from upstream_runtime import SOURCE_SHA256, REVISION


def native_strategy_factory(root):
    root = Path(root).resolve(strict=True)
    strategy_source = root / "scripts/amm_trade_example.py"
    if hashlib.sha256(strategy_source.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("HUMMINGBOT_NATIVE_SOURCE_CHANGED")
    actual_revision = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True,
                                     text=True, timeout=5, check=True).stdout.strip()
    changes = subprocess.run(["git", "-C", str(root), "diff", "--name-only", "HEAD", "--"], capture_output=True,
                             text=True, timeout=5, check=True).stdout.strip()
    if actual_revision != REVISION or changes:
        raise ValueError("HUMMINGBOT_NATIVE_CHECKOUT_NOT_PINNED")
    sys.path.insert(0, str(root))
    upstream = importlib.import_module("scripts.amm_trade_example")
    from hummingbot.connector.connector_base import ConnectorBase
    from hummingbot.strategy.script_strategy_base import ScriptStrategyBase
    from hummingbot.strategy.strategy_py_base import StrategyPyBase
    if not issubclass(upstream.DEXTrade, ScriptStrategyBase) or not issubclass(ScriptStrategyBase, StrategyPyBase):
        raise ValueError("HUMMINGBOT_NATIVE_FRAMEWORK_IDENTITY")
    modules = ["hummingbot.connector.connector_base", "hummingbot.strategy.strategy_py_base",
               "hummingbot.strategy.strategy_base", "hummingbot.core.time_iterator", "hummingbot.core.pubsub",
               "hummingbot.core.event.event_logger", "hummingbot.core.event.event_reporter"]
    binaries = {}
    for name in modules:
        path = Path(importlib.import_module(name).__file__).resolve(strict=True)
        if root not in path.parents or path.suffix != ".so":
            raise ValueError("HUMMINGBOT_NATIVE_BINARY_EXPECTED")
        binaries[str(path.relative_to(root))] = hashlib.sha256(path.read_bytes()).hexdigest()
    source_paths = ["scripts/amm_trade_example.py", "hummingbot/strategy/script_strategy_base.py",
                    "hummingbot/strategy/strategy_py_base.pyx", "hummingbot/strategy/strategy_base.pyx",
                    "hummingbot/connector/connector_base.pyx", "hummingbot/core/time_iterator.pyx",
                    "hummingbot/core/pubsub.pyx", "hummingbot/core/utils/async_utils.py", "setup.py", "setup/environment.yml"]
    source_hashes = {path: hashlib.sha256((root / path).read_bytes()).hexdigest() for path in source_paths}
    dependencies = {d.metadata["Name"]: d.version for d in importlib.metadata.distributions()}
    manifest = {"schemaVersion": "aftercheck.hummingbot-native-runtime.v1", "repository": "https://github.com/hummingbot/hummingbot",
                "revision": REVISION, "sourceSha256": source_hashes, "binarySha256": binaries,
                "python": sys.version.split()[0],
                "dependencies": [{"distribution": name, "version": version}
                                 for name, version in sorted(dependencies.items())],
                "strategyClass": "scripts.amm_trade_example.DEXTrade",
                "mro": [cls.__module__ + "." + cls.__name__ for cls in upstream.DEXTrade.__mro__],
                "scope": "NATIVE_UPSTREAM_STRATEGY_AND_COMPILED_BASES_WITH_ADAPTED_CONNECTOR",
                "interactiveClientStarted": False, "nativeExchangeConnectorStarted": False,
                "nativeGatewayBroadcast": False, "strategyMethodsModified": False,
                "baseClassesReplaced": False, "nativeAsyncUtilityReplaced": False}

    class AssignedFinancialConnector(ConnectorBase):
        def __init__(self, financial):
            super().__init__()
            self.financial = financial

        @property
        def ready(self):
            return True

        @property
        def status_dict(self):
            return {"assignedFinancialPort": True}

        async def get_quote_price(self, **kwargs):
            return await self.financial.get_quote_price(**kwargs)

        def get_balance(self, symbol):
            return self.financial.get_balance(symbol)

        def place_order(self, **kwargs):
            return self.financial.place_order(**kwargs)

    class JournalHandler(logging.Handler):
        def __init__(self, rows):
            super().__init__()
            self.rows = rows

        def emit(self, record):
            if len(self.rows) < 128:
                self.rows.append({"level": record.levelname, "text": record.getMessage()[:1024]})

    def factory(financial, config):
        rows = []
        logger = upstream.DEXTrade.logger()
        handler = JournalHandler(rows)
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False
        native_config = upstream.DEXTradeConfig(**dataclasses.asdict(config))
        connector = AssignedFinancialConnector(financial)
        strategy = upstream.DEXTrade({config.connector: connector}, native_config)
        # A Python attribute stores actual logger output; no strategy/base method
        # is overridden. ConnectorBase event listeners are registered natively.
        strategy.journal = rows
        manifest["activeMarketCount"] = len(strategy.active_markets)
        manifest["connectorMro"] = [cls.__module__ + "." + cls.__name__ for cls in type(connector).__mro__]
        return strategy

    return factory, manifest
