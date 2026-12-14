package com.saeedkolivand.metastream.goal.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saeedkolivand.metastream.core.ui.Secondary
import com.saeedkolivand.metastream.core.ui.Section
import com.saeedkolivand.metastream.core.ui.SystemBlue
import com.saeedkolivand.metastream.core.ui.TextRow
import com.saeedkolivand.metastream.goal.DonationHub
import com.saeedkolivand.metastream.goal.Site

/** iOS DonationSourcesSettingsView: one card row per site (status, secure key, help, Save). */
@Composable
fun DonationSourcesPage() {
    Section(
        "Donation sources",
        "Connect Cash App, PayPal and Zelle event senders through the authenticated Cloudflare webhook. Initial events are " +
            "imported without alerts; new events count toward the goal and are announced once."
    ) {
        for (site in Site.sources) {
            Column(Modifier.padding(vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(site.title, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                DonationHub.status[site]?.takeIf { it.isNotEmpty() }?.let { Text(it, color = Secondary, fontSize = 13.sp) }
                SecretField(site.keyLabel, DonationHub.key(site), site.help) { DonationHub.setKey(site, it) }
            }
        }
    }
}

/** A protected token field, its help and Save; an empty save removes the token. */
@Composable
private fun SecretField(label: String, saved: String, help: String, onSave: (String) -> Unit) {
    var text by remember(saved) { mutableStateOf(saved) }
    TextRow(label, text, { text = it }, secure = true)
    Text(help, color = Secondary, fontSize = 13.sp)
    Text(
        if (text.isEmpty() && saved.isNotEmpty()) "Remove" else "Save",
        Modifier.clickable(text != saved) { onSave(text) }.padding(vertical = 6.dp),
        color = if (text != saved) SystemBlue else Secondary,
        fontSize = 17.sp
    )
}
