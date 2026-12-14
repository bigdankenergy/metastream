import Chat
import CoreModel
import SwiftUI

/// Settings › Goal: the donation goal, manual and test donations; rates and the donation list are one level down.
/// The donation-site keys and the donate page have their own screens. Money is Decimal throughout (parsed from text, never Double).
public struct GoalSettingsView: View {
    @Environment(ChatFeed.self) var chat
    private let goal = GoalStore.shared
    private let rates = Rates.shared

    @State private var title = ""
    @State private var target = ""
    @State private var start = ""
    @State private var loaded = false

    @State private var addAmount = ""
    @State private var addNote = ""
    @State private var testAmount = "10"

    private func parse(_ s: String) -> Decimal? {
        Decimal(string: s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: "."))
    }

    private func money(_ d: Decimal) -> String { Money(d, goal.config.currency).display }

    public init() {}

    public var body: some View {
        Form {
            goalSection
            statusSection
            addSection
            testSection
            subScreensSection
        }
        .navigationTitle("Goal")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            guard !loaded else { return }
            loaded = true
            let c = goal.config
            title = c.title; target = "\(c.target)"; start = "\(c.start)"
        }
        .onChange(of: goal.currencyMigrationPending) { _, pending in
            guard !pending else { return }
            title = goal.config.title
            target = "\(goal.config.target)"
            start = "\(goal.config.start)"
        }
    }

    // MARK: sections

    private var subScreensSection: some View {
        Section {
            NavigationLink { GoalRatesView() } label: {
                LabeledContent("Rates", value: rates.tomanPerEuro.map { Money($0, "IRT").display } ?? "")
            }
            NavigationLink { GoalRecentView() } label: {
                LabeledContent("Recent donations", value: "\(goal.entries.count)")
            }
        } footer: {
            Text("Exchange rates, what subs and Bits are worth, and the donation list.")
        }
    }

    private var goalSection: some View {
        Section {
            if goal.currencyMigrationPending {
                Text("Converting your saved goal and donations to USD. "
                     + "Editing is unavailable until the required exchange rate is available.")
                    .foregroundStyle(.secondary)
            } else {
                TextField("Title", text: $title)
                TextField("Target (USD)", text: $target).keyboardType(.decimalPad)
                TextField("Already raised (USD)", text: $start).keyboardType(.decimalPad)
                Button("Save") {
                    if let t = parse(target), let s = parse(start) { goal.update(title: title, target: t, start: s) }
                }
                .disabled(parse(target) == nil || parse(start) == nil)
                Button("Reset goal", role: .destructive) {
                    goal.reset(title: title, target: parse(target) ?? goal.config.target,
                               start: parse(start) ?? 0)
                }
            }
        } header: { Text("Goal") } footer: {
            Text("The goal target and starting amount are in US dollars. "
                     + "Donations in other currencies are converted to USD. Reset clears the list.")
        }
    }

    private var statusSection: some View {
        Section("Status") {
            if goal.currencyMigrationPending {
                Text("Waiting for exchange rates before showing the converted total.")
                    .foregroundStyle(.secondary)
            } else {
                let pct = Int(goal.progress * 100)
                LabeledContent("Raised", value: "\(money(goal.total)) / \(money(goal.config.target)) (\(pct)%)")
                if goal.pendingCount > 0 {
                    LabeledContent("Waiting for a rate", value: "\(goal.pendingCount)")
                }
            }
        }
    }

    private var addSection: some View {
        Section {
            TextField("Amount (USD)", text: $addAmount).keyboardType(.numbersAndPunctuation)
            TextField("Note", text: $addNote)
            Button("Add") {
                if let d = parse(addAmount), d != 0 {
                    goal.addManual(Money(d, "USD"), note: addNote)
                    addAmount = ""; addNote = ""
                }
            }
            .disabled((parse(addAmount) ?? 0) == 0 || goal.currencyMigrationPending)
        } header: { Text("Add amount") } footer: {
            Text("Cash or a bank transfer in US dollars. A negative amount corrects a mistake.")
        }
    }

    private var testSection: some View {
        Section {
            TextField("Amount (USD)", text: $testAmount).keyboardType(.decimalPad)
            Button("Send test donation") {
                if let d = parse(testAmount), d > 0 {
                    let m = Money(d, "USD")
                    goal.test(m)
                    chat.yield(ChatEvent(kind: .tip, user: "Test", text: "Test donation", money: m, origin: "test-donation"))
                }
            }
            .disabled(goal.currencyMigrationPending || (parse(testAmount) ?? 0) <= 0)
            Button("Send 100 Bits test") {
                chat.yield(ChatEvent(kind: .cheer, user: "Test", text: "Test donation", count: 100, origin: "test-donation"))
                goal.test(Money(100 * DonationPrices.price("bit"), "USD"))
            }
            .disabled(goal.currencyMigrationPending)
        } header: { Text("Test donation") } footer: {
            Text("Moves the bar for 10 seconds and shows the alert. Neither test is counted.")
        }
    }
}
