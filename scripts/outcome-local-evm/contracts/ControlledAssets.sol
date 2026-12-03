// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice Zero-value test asset for the isolated Aftercheck execution harness.
/// No fees, rebase, proxy, admin transfer, hook, or hidden balance mutation.
contract ControlledToken {
    string public constant name = "Aftercheck Local Test Token";
    string public constant symbol = "LOCAL_TEST";
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(uint256 supply) {
        totalSupply = supply;
        balanceOf[msg.sender] = supply;
        emit Transfer(address(0), msg.sender, supply);
    }
    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }
    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }
    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 permitted = allowance[from][msg.sender];
        require(permitted >= amount, "ALLOWANCE");
        if (permitted != type(uint256).max) allowance[from][msg.sender] = permitted - amount;
        _transfer(from, to, amount);
        return true;
    }
    function _transfer(address from, address to, uint256 amount) private {
        require(to != address(0), "ZERO_RECIPIENT");
        require(balanceOf[from] >= amount, "BALANCE");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}

interface IControlledPool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function mint(address recipient, int24 tickLower, int24 tickUpper, uint128 amount, bytes calldata data)
        external returns (uint256 amount0, uint256 amount1);
}

/// @notice Liquidity setup helper, never part of a verified swap transaction.
contract ControlledLiquidity {
    address private expectedPool;
    function seed(address pool, uint128 liquidity) external {
        require(expectedPool == address(0), "BUSY");
        expectedPool = pool;
        IControlledPool(pool).mint(address(this), -60000, 60000, liquidity, "");
        expectedPool = address(0);
    }
    function uniswapV3MintCallback(uint256 amount0, uint256 amount1, bytes calldata) external {
        require(msg.sender == expectedPool && msg.sender != address(0), "POOL");
        ControlledToken(IControlledPool(msg.sender).token0()).transfer(msg.sender, amount0);
        ControlledToken(IControlledPool(msg.sender).token1()).transfer(msg.sender, amount1);
    }
}
