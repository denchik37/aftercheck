"""One cooperative decision, executed by Condor's real routine subsystem.

This is an Aftercheck extension, not a shipped Condor investment strategy.
The operator supplies private process configuration; this routine's only
argument is an idempotency prefix. No executor or wallet tool is mounted.
"""

from pydantic import BaseModel, ConfigDict, Field

from condor_control_tower import cooperate


class Config(BaseModel):
    """Consult the assigned financial authority and record a cooperative decision."""

    model_config = ConfigDict(extra="forbid", strict=True)
    prefix: str = Field(default="condor", min_length=1, max_length=40,
                        pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
    resume: bool = False


async def run(config: Config, context):
    return await cooperate(config.prefix, resume=config.resume)
