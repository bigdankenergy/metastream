import SwiftUI

/// Settings › Donation sources: one key per donation site (status, secure key, Save).
public struct DonationSourcesSettingsView: View {
    private let hub = DonationHub.shared

    public init() {}

    public var body: some View {
        Form {
            Section {
                ForEach(DonationHub.Site.allCases, id: \.self) { site in
                    SiteKeyRow(site: site, status: hub.status[site] ?? "")
                }
            } header: { Text("Donation sources") }
        }
        .navigationTitle("Donation sources")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// A donation site: status, its key (secure) and Save.
private struct SiteKeyRow: View {
    let site: DonationHub.Site
    let status: String
    @State private var key = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(site.title).font(.headline)
            if !status.isEmpty { Text(status).font(.footnote).foregroundStyle(.secondary) }
            SecureField(site.keyLabel, text: $key).textInputAutocapitalization(.never).autocorrectionDisabled()
            Text(site.help).font(.footnote).foregroundStyle(.secondary)
            Button("Save") { DonationHub.shared.setKey(site, key) }.buttonStyle(.borderless)
        }
        .onAppear {
            key = DonationHub.shared.key(site)
        }
    }
}
