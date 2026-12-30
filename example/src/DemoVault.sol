// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// A demo with mistakes planted in it on purpose. Never deploy this.

interface IERC20 {
    function balanceOf(address who) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

contract DemoVault {
    IERC20 public immutable token;
    address public owner;
    bool public paused;

    uint256 public exitFeeBps = 50;
    uint256 public feesOwed;
    uint256 public totalShares;
    mapping(address => uint256) public sharesOf;

    error NotOwner();
    error Paused();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    constructor(IERC20 token_) {
        token = token_;
        owner = msg.sender;
    }

    function totalAssets() public view returns (uint256) {
        return token.balanceOf(address(this));
    }

    function deposit(uint256 amount) external whenNotPaused returns (uint256 shares) {
        uint256 assets = totalAssets();
        shares = totalShares == 0 ? amount : (amount * totalShares) / assets;
        totalShares += shares;
        sharesOf[msg.sender] += shares;
        token.transferFrom(msg.sender, address(this), amount);
    }

    function withdraw(uint256 shares) external whenNotPaused returns (uint256 paid) {
        uint256 amount = (shares * totalAssets()) / totalShares;
        uint256 fee = (amount * exitFeeBps) / 10_000;
        sharesOf[msg.sender] -= shares;
        totalShares -= shares;
        feesOwed += fee;
        paid = amount - fee;
        token.transfer(msg.sender, paid);
    }

    function collectFees(address to) external onlyOwner {
        uint256 amount = feesOwed;
        feesOwed = 0;
        token.transfer(to, amount);
    }

    function setExitFee(uint256 bps) external onlyOwner {
        exitFeeBps = bps;
    }

    function setPaused(bool value) external onlyOwner {
        paused = value;
    }
}
