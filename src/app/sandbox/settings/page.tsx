export const metadata = {
  title: " ",
};

export default function HarborSettingsPage() {
  return (
    <div className="max-w-lg">
      <h3 className="text-2xl font-semibold">Workspace</h3>
      <p className="mt-1 text-sm text-[#8a8378]">
        Notification and invoice defaults for this Harbor account.
      </p>
      <form action="/sandbox/crash" method="get" className="mt-6 space-y-4">
        <label className="block text-sm">
          Reply-to address
          <input
            name="replyTo"
            className="mt-1 block w-full rounded border border-[#ddd4c6] bg-white px-3 py-2"
            defaultValue="bills@harbor.example"
          />
        </label>
        <button
          type="submit"
          className="rounded-md bg-[#16332e] px-4 py-2 text-sm text-white"
        >
          Save changes
        </button>
      </form>
    </div>
  );
}
