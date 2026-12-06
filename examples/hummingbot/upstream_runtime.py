"""Execute a pinned, unchanged upstream strategy class with explicit local ports.

This is not a Hummingbot client installation. The entire DEXTrade class is compiled
from the retained upstream source; its imports/config/framework are replaced by
the small ports below. No strategy method, condition or state update is rewritten.
Only this fixed hash-verified source is executable, never imported agent content.
"""
from __future__ import annotations

import ast
import asyncio
import hashlib
import json
import logging
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Dict

SOURCE_SHA256 = "6203da1faf57c57cd4830c0d6d9a54dcbfd0c64435aefd284cf2b0aec95f0faa"
REVISION = "1fe83f7e78c380e5a6057d7eeac1e9abeabd8578"
SOURCE_PATH = "scripts/amm_trade_example.py"


@dataclass(frozen=True)
class StrategyConfig:
    connector: str
    trading_pair: str
    target_price: Decimal
    trigger_above: bool
    is_buy: bool
    amount: Decimal
    check_interval: int = 10

    def __post_init__(self):
        if (not isinstance(self.amount, Decimal) or not self.amount.is_finite() or self.amount <= 0 or
                not isinstance(self.target_price, Decimal) or not self.target_price.is_finite() or self.target_price <= 0 or
                type(self.check_interval) is not int or not 1 <= self.check_interval <= 86400 or
                type(self.is_buy) is not bool or type(self.trigger_above) is not bool):
            raise ValueError("HUMMINGBOT_STRATEGY_CONFIGURATION")


class ScriptPort:
    """Only the constructor and logging interfaces this strategy uses.

    This port has no buy/sell method, wallet, Gateway, filesystem or networking.
    The retained strategy's fill hooks are not invoked by this qualification.
    """
    def __init__(self, connectors):
        self.connectors = connectors
        self.journal = []

    def log_with_clock(self, level, text):
        if len(self.journal) >= 128:
            raise RuntimeError("HUMMINGBOT_JOURNAL_LIMIT")
        self.journal.append({"level": logging.getLevelName(level), "text": str(text)[:1024]})

    def notify_hb_app_with_timestamp(self, text):
        self.log_with_clock(logging.INFO, text)


def load_strategy_class(*, clock=datetime, schedule=asyncio.create_task):
    source_path = Path(__file__).parent / "upstream" / "amm_trade_example.py"
    source = source_path.read_bytes()
    if hashlib.sha256(source).hexdigest() != SOURCE_SHA256:
        raise ValueError("HUMMINGBOT_UPSTREAM_SOURCE_CHANGED")
    tree = ast.parse(source, filename=SOURCE_PATH)
    classes = [node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "DEXTrade"]
    if len(classes) != 1:
        raise ValueError("HUMMINGBOT_UPSTREAM_CLASS")
    # Execute every method and class statement unchanged. Imports and the
    # Pydantic config class are not executed, avoiding pretending compiled
    # Hummingbot framework extensions have been installed.
    namespace = {"__name__": "aftercheck_hummingbot_upstream", "ScriptStrategyBase": ScriptPort,
                 "DEXTradeConfig": StrategyConfig, "ConnectorBase": object, "OrderFilledEvent": object,
                 "Dict": Dict, "Decimal": Decimal, "datetime": clock, "logging": logging,
                 "safe_ensure_future": schedule}
    exec(compile(ast.Module(body=classes, type_ignores=[]), SOURCE_PATH, "exec"), namespace)
    return namespace["DEXTrade"]


def strategy_state(strategy):
    return {"tradeExecuted": strategy.trade_executed, "tradeInProgress": strategy.trade_in_progress,
            "orderId": strategy.order_id, "lastPrice": str(strategy.last_price) if strategy.last_price is not None else None,
            "initialBaseBalance": str(strategy.initial_base_balance) if strategy.initial_base_balance is not None else None,
            "initialQuoteBalance": str(strategy.initial_quote_balance) if strategy.initial_quote_balance is not None else None}


def provenance():
    return json.loads((Path(__file__).parent / "provenance.json").read_text())
