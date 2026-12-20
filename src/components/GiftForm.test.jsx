import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import GiftForm from "./GiftForm";
import { PAYMENT_ADDRESS } from "@/common";

const { mockPostGift } = vi.hoisted(() => ({
  mockPostGift: vi.fn(),
}));

vi.mock("@/api", () => ({
  postGift: (...args) => mockPostGift(...args),
}));

const OTHER = "other-address-bbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const RECIPIENT = "recipient-cccccccccccccccccccccccccccccccc";

describe("GiftForm", () => {
  beforeEach(() => {
    mockPostGift.mockReset();
  });

  it("hides the form unless the connected wallet is the treasury", () => {
    render(
      <GiftForm account={OTHER} provider={{ signMessage: vi.fn() }} />
    );
    expect(screen.queryByTestId("form-gift")).toBeNull();
  });

  it("signs and gifts a name when the treasury wallet is connected", async () => {
    const onGifted = vi.fn();
    const provider = {
      signMessage: vi.fn().mockResolvedValue({
        publicKeyHex: "pub",
        signature: { c: "c", s: "s" },
      }),
    };
    mockPostGift.mockResolvedValue({
      name: "gift.nock",
      owner: RECIPIENT,
      address: RECIPIENT,
    });

    render(
      <GiftForm
        account={PAYMENT_ADDRESS}
        provider={provider}
        onGifted={onGifted}
      />
    );

    fireEvent.change(screen.getByTestId("input-gift-name"), {
      target: { value: "Gift" },
    });
    fireEvent.change(screen.getByTestId("input-gift-address"), {
      target: { value: RECIPIENT },
    });
    fireEvent.click(screen.getByTestId("button-gift"));

    await waitFor(() => expect(onGifted).toHaveBeenCalled());
    expect(provider.signMessage).toHaveBeenCalledTimes(1);
    const signed = provider.signMessage.mock.calls[0][0];
    expect(JSON.parse(signed)).toMatchObject({
      kind: "gift",
      name: "gift.nock",
      address: RECIPIENT,
    });
    expect(mockPostGift).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "gift.nock",
        address: RECIPIENT,
        publicKey: "pub",
        signature: { c: "c", s: "s" },
      })
    );
    expect(screen.getByTestId("text-gift-status")).toHaveTextContent(
      "Gifted gift.nock"
    );
  });
});
