import { describe, expect, it, vi, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface MintRecord {
  amount: number;
  recipient: string;
  metadata: string;
  timestamp: number;
  biodiversityImpact: string;
  carbonAmount: number;
  projectId: number | null;
  verified: boolean;
}

interface RetiredRecord {
  amount: number;
  retiree: string;
  reason: string;
  timestamp: number;
}

interface ContractState {
  admin: string;
  paused: boolean;
  totalSupply: number;
  mintCounter: number;
  balances: Map<string, number>;
  minters: Map<string, boolean>;
  mintRecords: Map<number, MintRecord>;
  retiredCredits: Map<number, RetiredRecord>;
}

class CreditIssuerMock {
  private state: ContractState = {
    admin: "deployer",
    paused: false,
    totalSupply: 0,
    mintCounter: 0,
    balances: new Map(),
    minters: new Map([["deployer", true]]),
    mintRecords: new Map(),
    retiredCredits: new Map(),
  };

  private MAX_METADATA_LEN = 500;
  private MAX_IMPACT_LEN = 200;
  private ERR_UNAUTHORIZED = 100;
  private ERR_PAUSED = 101;
  private ERR_INVALID_AMOUNT = 102;
  private ERR_INVALID_RECIPIENT = 103;
  private ERR_INVALID_MINTER = 104;
  private ERR_ALREADY_REGISTERED = 105;
  private ERR_METADATA_TOO_LONG = 106;
  private ERR_INVALID_METADATA = 107;
  private ERR_INSUFFICIENT_BALANCE = 109;
  private ERR_INVALID_ID = 110;

  getName(): ClarityResponse<string> {
    return { ok: true, value: "EcoCredit" };
  }

  getSymbol(): ClarityResponse<string> {
    return { ok: true, value: "ECC" };
  }

  getDecimals(): ClarityResponse<number> {
    return { ok: true, value: 6 };
  }

  getTotalSupply(): ClarityResponse<number> {
    return { ok: true, value: this.state.totalSupply };
  }

  getBalance(account: string): ClarityResponse<number> {
    return { ok: true, value: this.state.balances.get(account) ?? 0 };
  }

  getMintRecord(id: number): ClarityResponse<MintRecord | null> {
    return { ok: true, value: this.state.mintRecords.get(id) ?? null };
  }

  getRetiredCredit(id: number): ClarityResponse<RetiredRecord | null> {
    return { ok: true, value: this.state.retiredCredits.get(id) ?? null };
  }

  isMinter(account: string): ClarityResponse<boolean> {
    return { ok: true, value: this.state.minters.get(account) ?? false };
  }

  isPaused(): ClarityResponse<boolean> {
    return { ok: true, value: this.state.paused };
  }

  setAdmin(caller: string, newAdmin: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  pauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.paused = false;
    return { ok: true, value: true };
  }

  addMinter(caller: string, minter: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (this.state.minters.has(minter)) {
      return { ok: false, value: this.ERR_ALREADY_REGISTERED };
    }
    this.state.minters.set(minter, true);
    return { ok: true, value: true };
  }

  removeMinter(caller: string, minter: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.minters.set(minter, false);
    return { ok: true, value: true };
  }

  mint(
    caller: string,
    amount: number,
    recipient: string,
    metadata: string,
    biodiversityImpact: string,
    carbonAmount: number,
    projectId: number | null
  ): ClarityResponse<number> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (!this.state.minters.get(caller)) {
      return { ok: false, value: this.ERR_INVALID_MINTER };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    if (recipient === "deployer") { // Simulating CONTRACT_OWNER restriction
      return { ok: false, value: this.ERR_INVALID_RECIPIENT };
    }
    if (metadata.length > this.MAX_METADATA_LEN) {
      return { ok: false, value: this.ERR_METADATA_TOO_LONG };
    }
    if (biodiversityImpact.length > this.MAX_IMPACT_LEN) {
      return { ok: false, value: this.ERR_INVALID_METADATA };
    }
    const currentBalance = this.state.balances.get(recipient) ?? 0;
    this.state.balances.set(recipient, currentBalance + amount);
    this.state.totalSupply += amount;
    const id = this.state.mintCounter + 1;
    this.state.mintRecords.set(id, {
      amount,
      recipient,
      metadata,
      timestamp: Date.now(),
      biodiversityImpact,
      carbonAmount,
      projectId,
      verified: false,
    });
    this.state.mintCounter = id;
    return { ok: true, value: id };
  }

  verifyMint(caller: string, id: number): ClarityResponse<boolean> {
    if (!this.state.minters.get(caller)) {
      return { ok: false, value: this.ERR_INVALID_MINTER };
    }
    const record = this.state.mintRecords.get(id);
    if (!record) {
      return { ok: false, value: this.ERR_INVALID_ID };
    }
    record.verified = true;
    this.state.mintRecords.set(id, record);
    return { ok: true, value: true };
  }

  transfer(caller: string, amount: number, sender: string, recipient: string): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (caller !== sender) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    if (recipient === "deployer") {
      return { ok: false, value: this.ERR_INVALID_RECIPIENT };
    }
    const senderBalance = this.state.balances.get(sender) ?? 0;
    if (senderBalance < amount) {
      return { ok: false, value: this.ERR_INSUFFICIENT_BALANCE };
    }
    this.state.balances.set(sender, senderBalance - amount);
    const recipientBalance = this.state.balances.get(recipient) ?? 0;
    this.state.balances.set(recipient, recipientBalance + amount);
    return { ok: true, value: true };
  }

  burn(caller: string, amount: number, reason: string): ClarityResponse<number> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    const balance = this.state.balances.get(caller) ?? 0;
    if (balance < amount) {
      return { ok: false, value: this.ERR_INSUFFICIENT_BALANCE };
    }
    this.state.balances.set(caller, balance - amount);
    this.state.totalSupply -= amount;
    const id = this.state.mintCounter + 1; // Reusing counter for simplicity
    this.state.retiredCredits.set(id, {
      amount,
      retiree: caller,
      reason,
      timestamp: Date.now(),
    });
    this.state.mintCounter = id;
    return { ok: true, value: id };
  }

  // Simulate batch mint for testing
  batchMint(caller: string, entries: Array<{recip: string, amt: number, meta: string, bio: string, carb: number, proj: number | null}>): ClarityResponse<number> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (!this.state.minters.get(caller)) {
      return { ok: false, value: this.ERR_INVALID_MINTER };
    }
    let count = 0;
    for (const entry of entries) {
      const res = this.mint(caller, entry.amt, entry.recip, entry.meta, entry.bio, entry.carb, entry.proj);
      if (!res.ok) {
        return res;
      }
      count++;
    }
    return { ok: true, value: count };
  }
}

// Test accounts
const accounts = {
  deployer: "deployer",
  minter: "wallet_1",
  user1: "wallet_2",
  user2: "wallet_3",
};

describe("CreditIssuer Contract", () => {
  let contract: CreditIssuerMock;

  beforeEach(() => {
    contract = new CreditIssuerMock();
    vi.resetAllMocks();
  });

  it("should initialize with correct token metadata", () => {
    expect(contract.getName()).toEqual({ ok: true, value: "EcoCredit" });
    expect(contract.getSymbol()).toEqual({ ok: true, value: "ECC" });
    expect(contract.getDecimals()).toEqual({ ok: true, value: 6 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 0 });
  });

  it("should allow admin to add minter", () => {
    const addMinter = contract.addMinter(accounts.deployer, accounts.minter);
    expect(addMinter).toEqual({ ok: true, value: true });

    const isMinter = contract.isMinter(accounts.minter);
    expect(isMinter).toEqual({ ok: true, value: true });
  });

  it("should prevent non-admin from adding minter", () => {
    const addMinter = contract.addMinter(accounts.user1, accounts.user2);
    expect(addMinter).toEqual({ ok: false, value: 100 });
  });

  it("should allow minter to mint credits with detailed metadata", () => {
    contract.addMinter(accounts.deployer, accounts.minter);
    
    const mintResult = contract.mint(
      accounts.minter,
      1000000, // 1.000000 tokens
      accounts.user1,
      "Restoration Project XYZ",
      "10 hectares of forest restored",
      500000, // 500 kg CO2
      42 // project ID
    );
    expect(mintResult).toEqual({ ok: true, value: 1 });
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 1000000 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 1000000 });

    const mintRecord = contract.getMintRecord(1);
    expect(mintRecord).toEqual({
      ok: true,
      value: expect.objectContaining({
        amount: 1000000,
        recipient: accounts.user1,
        metadata: "Restoration Project XYZ",
        biodiversityImpact: "10 hectares of forest restored",
        carbonAmount: 500000,
        projectId: 42,
        verified: false,
      }),
    });
  });

  it("should prevent non-minter from minting", () => {
    const mintResult = contract.mint(
      accounts.user1,
      1000000,
      accounts.user1,
      "Unauthorized",
      "Impact",
      100,
      null
    );
    expect(mintResult).toEqual({ ok: false, value: 104 });
  });

  it("should allow verification of mint record", () => {
    contract.addMinter(accounts.deployer, accounts.minter);
    contract.mint(
      accounts.minter,
      1000000,
      accounts.user1,
      "Test",
      "Impact",
      100,
      null
    );

    const verifyResult = contract.verifyMint(accounts.minter, 1);
    expect(verifyResult).toEqual({ ok: true, value: true });

    const record = contract.getMintRecord(1);
    expect(record.value?.verified).toBe(true);
  });

  it("should allow token transfer", () => {
    contract.addMinter(accounts.deployer, accounts.minter);
    contract.mint(accounts.minter, 1000000, accounts.user1, "Test", "Impact", 100, null);

    const transferResult = contract.transfer(
      accounts.user1,
      500000,
      accounts.user1,
      accounts.user2
    );
    expect(transferResult).toEqual({ ok: true, value: true });
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 500000 });
    expect(contract.getBalance(accounts.user2)).toEqual({ ok: true, value: 500000 });
  });

  it("should prevent transfer with insufficient balance", () => {
    contract.addMinter(accounts.deployer, accounts.minter);
    contract.mint(accounts.minter, 100000, accounts.user1, "Test", "Impact", 100, null);

    const transferResult = contract.transfer(
      accounts.user1,
      200000,
      accounts.user1,
      accounts.user2
    );
    expect(transferResult).toEqual({ ok: false, value: 109 });
  });

  it("should allow burning (retiring) credits", () => {
    contract.addMinter(accounts.deployer, accounts.minter);
    contract.mint(accounts.minter, 1000000, accounts.user1, "Test", "Impact", 100, null);

    const burnResult = contract.burn(accounts.user1, 300000, "Offset corporate emissions");
    expect(burnResult).toEqual({ ok: true, value: 2 }); // ID 2 since mintCounter incremented
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 700000 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 700000 });

    const retired = contract.getRetiredCredit(2);
    expect(retired).toEqual({
      ok: true,
      value: expect.objectContaining({
        amount: 300000,
        retiree: accounts.user1,
        reason: "Offset corporate emissions",
      }),
    });
  });

  it("should pause and unpause contract operations", () => {
    const pauseResult = contract.pauseContract(accounts.deployer);
    expect(pauseResult).toEqual({ ok: true, value: true });
    expect(contract.isPaused()).toEqual({ ok: true, value: true });

    const mintDuringPause = contract.mint(
      accounts.deployer,
      1000000,
      accounts.user1,
      "Paused",
      "Impact",
      100,
      null
    );
    expect(mintDuringPause).toEqual({ ok: false, value: 101 });

    const unpauseResult = contract.unpauseContract(accounts.deployer);
    expect(unpauseResult).toEqual({ ok: true, value: true });
    expect(contract.isPaused()).toEqual({ ok: true, value: false });
  });

  it("should prevent metadata exceeding max length in mint", () => {
    contract.addMinter(accounts.deployer, accounts.minter);
    
    const longMetadata = "a".repeat(501);
    const mintResult = contract.mint(
      accounts.minter,
      1000000,
      accounts.user1,
      longMetadata,
      "Valid impact",
      100,
      null
    );
    expect(mintResult).toEqual({ ok: false, value: 106 });
  });

  it("should prevent biodiversity impact exceeding max length", () => {
    contract.addMinter(accounts.deployer, accounts.minter);
    
    const longImpact = "a".repeat(201);
    const mintResult = contract.mint(
      accounts.minter,
      1000000,
      accounts.user1,
      "Valid meta",
      longImpact,
      100,
      null
    );
    expect(mintResult).toEqual({ ok: false, value: 107 });
  });

  it("should handle batch minting successfully", () => {
    contract.addMinter(accounts.deployer, accounts.minter);
    
    const entries = [
      { recip: accounts.user1, amt: 1000000, meta: "Batch1", bio: "Impact1", carb: 100, proj: null },
      { recip: accounts.user2, amt: 2000000, meta: "Batch2", bio: "Impact2", carb: 200, proj: 43 },
    ];
    const batchResult = contract.batchMint(accounts.minter, entries);
    expect(batchResult).toEqual({ ok: true, value: 2 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 3000000 });
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 1000000 });
    expect(contract.getBalance(accounts.user2)).toEqual({ ok: true, value: 2000000 });
  });
});