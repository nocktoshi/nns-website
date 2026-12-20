import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import AddressForm from "./AddressForm";

const { mockPostSetAddress } = vi.hoisted(() => ({
  mockPostSetAddress: vi.fn(),
}));

vi.mock("@/api", () => ({
  postSetAddress: (...args) => mockPostSetAddress(...args),
}));

const OWNER = "owner-address-aaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "other-address-bbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const NEXT = "next-address-cccccccccccccccccccccccccccccc";

function domain(overrides = {}) {
  return {
    name: "ab.nock",
    owner: OWNER,
    address: OWNER,
    status: "registered",
    ...overrides,
  };
}

describe("AddressForm", () => {
  beforeEach(() => {
    mockPostSetAddress.mockReset();
  });

  it("hides the form when the connected wallet does not own the name", () => {
    render(
      <AddressForm
        domain={domain()}
        owner={OTHER}
        provider={{ signMessage: vi.fn() }}
      />
    );
    expect(screen.queryByTestId("form-address-ab.nock")).toBeNull();
  });

  it("refreshes the resolved address after a successful retarget", async () => {
    const onUpdated = vi.fn();
    const provider = {
      signMessage: vi.fn().mockResolvedValue({
        publicKeyHex: "pub",
        signature: { c: "c", s: "s" },
      }),
    };
    mockPostSetAddress.mockResolvedValue({
      name: "ab.nock",
      owner: OWNER,
      address: NEXT,
    });

    const { rerender } = render(
      <AddressForm
        domain={domain()}
        owner={OWNER}
        provider={provider}
        onUpdated={onUpdated}
      />
    );

    expect(screen.getByTestId("text-resolved-ab.nock")).toHaveTextContent(OWNER);
    fireEvent.change(screen.getByTestId("input-address-ab.nock"), {
      target: { value: NEXT },
    });
    fireEvent.click(screen.getByTestId("button-set-address-ab.nock"));

    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(provider.signMessage).toHaveBeenCalledTimes(1);
    expect(mockPostSetAddress).toHaveBeenCalledTimes(1);
    expect(onUpdated).toHaveBeenCalledWith({
      name: "ab.nock",
      owner: OWNER,
      address: NEXT,
    });

    rerender(
      <AddressForm
        domain={domain({ address: NEXT })}
        owner={OWNER}
        provider={provider}
        onUpdated={onUpdated}
      />
    );
    expect(screen.getByTestId("text-resolved-ab.nock")).toHaveTextContent(NEXT);
  });
});
