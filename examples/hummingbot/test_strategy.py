"""Tests of actual unchanged upstream strategy behavior, separate from finance.

Connector values here are explicitly fixtures. Actual F1/F3 decisions are tested
by the cross-transport local-EVM adoption harness, not supplied by these fixtures.
"""
import asyncio
import hashlib
import unittest
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path

from consumer import FinancialDeferral, raw, units
from upstream_runtime import SOURCE_SHA256, StrategyConfig, load_strategy_class, strategy_state


class ConnectorFixture:
    def __init__(self, price=Decimal("0.997")):
        self.price = price
        self.quotes = 0
        self.placements = []

    async def get_quote_price(self, **args):
        self.quotes += 1
        return self.price

    def get_balance(self, _symbol):
        return None

    def place_order(self, **args):
        self.placements.append(args)
        raise FinancialDeferral("FIXTURE_ADVISORY_WAIT_NOT_EXECUTION")


def config(*, above=False):
    return StrategyConfig(connector="fixture", trading_pair="TESTIN-TESTOUT", target_price=Decimal("1"),
                          trigger_above=above, is_buy=False, amount=Decimal("400000"), check_interval=10)


class UpstreamStrategyTests(unittest.IsolatedAsyncioTestCase):
    async def test_genuine_trigger_and_retry_flags_preserved(self):
        connector = ConnectorFixture()
        strategy = load_strategy_class()({"fixture": connector}, config())
        await strategy.check_price_and_trade()
        self.assertEqual(len(connector.placements), 1)
        self.assertEqual(connector.placements[0]["amount"], Decimal("400000"))
        self.assertFalse(strategy.trade_executed)
        self.assertFalse(strategy.trade_in_progress)
        self.assertIsNone(strategy.order_id)
        self.assertTrue(any("Error submitting trade" in event["text"] for event in strategy.journal))
        await strategy.check_price_and_trade()
        self.assertEqual(len(connector.placements), 2)

    async def test_negative_threshold_and_equal_price_never_request_placement(self):
        for value in (Decimal("1.001"), Decimal("1")):
            connector = ConnectorFixture(value)
            strategy = load_strategy_class()({"fixture": connector}, config())
            await strategy.check_price_and_trade()
            self.assertEqual(connector.quotes, 1)
            self.assertEqual(connector.placements, [])
            self.assertFalse(strategy.trade_in_progress)
            self.assertFalse(strategy.trade_executed)

    async def test_above_trigger_uses_original_strict_comparison(self):
        connector = ConnectorFixture(Decimal("1.001"))
        strategy = load_strategy_class()({"fixture": connector}, config(above=True))
        await strategy.check_price_and_trade()
        self.assertEqual(len(connector.placements), 1)

    async def test_in_progress_or_executed_never_quotes_again(self):
        for flag in ("trade_in_progress", "trade_executed"):
            connector = ConnectorFixture()
            strategy = load_strategy_class()({"fixture": connector}, config())
            setattr(strategy, flag, True)
            await strategy.check_price_and_trade()
            self.assertEqual(connector.quotes, 0)
            self.assertEqual(connector.placements, [])

    async def test_original_tick_interval_enforced(self):
        class Clock:
            value = datetime(2026, 12, 6, 0, 0, 0)
            @classmethod
            def now(cls):
                return cls.value
        tasks = []
        def schedule(coro):
            task = asyncio.create_task(coro)
            tasks.append(task)
            return task
        connector = ConnectorFixture(Decimal("1.1"))
        strategy = load_strategy_class(clock=Clock, schedule=schedule)({"fixture": connector}, config())
        strategy.on_tick()
        await asyncio.gather(*tasks)
        Clock.value += timedelta(seconds=9)
        strategy.on_tick()
        self.assertEqual(len(tasks), 1)
        Clock.value += timedelta(seconds=1)
        strategy.on_tick()
        await asyncio.gather(*tasks)
        self.assertEqual(connector.quotes, 2)

    async def test_quote_failure_returns_to_wait_without_placing(self):
        class MissingQuote(ConnectorFixture):
            async def get_quote_price(self, **args):
                raise FinancialDeferral("FIXTURE_QUOTE_UNAVAILABLE")
        connector = MissingQuote()
        strategy = load_strategy_class()({"fixture": connector}, config())
        await strategy.check_price_and_trade()
        self.assertEqual(connector.placements, [])
        self.assertFalse(strategy.trade_in_progress)

    def test_exact_upstream_file_is_retained_and_entire_class_loaded(self):
        source = (Path(__file__).parent / "upstream" / "amm_trade_example.py").read_bytes()
        self.assertEqual(hashlib.sha256(source).hexdigest(), SOURCE_SHA256)
        cls = load_strategy_class()
        for name in ("init_markets", "check_price_and_trade", "on_tick", "did_fill_order", "_fetch_final_balances", "format_status"):
            self.assertTrue(callable(getattr(cls, name)))
        self.assertEqual(cls.check_price_and_trade.__code__.co_filename, "scripts/amm_trade_example.py")

    def test_exact_unit_conversion_and_bad_financial_values(self):
        self.assertEqual(units("400000000000000000000001"), Decimal("400000.000000000000000001"))
        for value in (1.0, 1, True, "01", "1.0", "1e18", "-1", " 1", None, str(1 << 256)):
            with self.assertRaises(ValueError):
                raw(value)


if __name__ == "__main__":
    unittest.main()
