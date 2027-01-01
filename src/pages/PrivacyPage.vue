<script setup lang="ts">
import PageHeader from '@/components/PageHeader.vue'

// Google asks for this page. Whoever changes what the app stores, or who receives it, changes it here too.
</script>

<template>
  <div class="page narrow">
    <PageHeader title="Privacy" parent="/" />
    <article class="card pad text">
      <p>Splitmaar helps you track what you spend and split bills with friends. It shows no ads and does not follow you around, and your data is not sold.</p>
      <p class="small muted">Last changed on 1 January 2027</p>

      <h2>What is saved</h2>
      <ul>
        <li><strong>Your account:</strong> your email address, name and username. Your password is saved in a form that nobody can read.</li>
        <li><strong>If you sign in with Google:</strong> Google gives the app your name, email address and picture, and nothing else.</li>
        <li><strong>If you add them:</strong> a profile picture and your UPI ID.</li>
        <li><strong>What you enter:</strong> expenses, groups, payments, budgets, comments and photos of bills.</li>
      </ul>
      <p>When the app reads the text on a photo of a bill, it does so on your device.</p>

      <h2>Who can see it</h2>
      <ul>
        <li><strong>Personal expenses and budgets:</strong> only you.</li>
        <li><strong>Groups:</strong> every member sees the expenses, payments, comments and photos of the group. They also see your name, username, picture and UPI ID, but not your email address.</li>
        <li><strong>Your profile picture:</strong> anyone who knows its exact web address can open it.</li>
        <li><strong>The person who runs Splitmaar</strong> can open the database, to fix problems and restore backups.</li>
      </ul>

      <h2>Services that help</h2>
      <p>The app needs these services. They also see technical data such as your IP address when your device connects to them.</p>
      <ul>
        <li><strong>Supabase</strong> stores the accounts, data and photos, in Mumbai, India.</li>
        <li><strong>Cloudflare</strong> delivers the website.</li>
        <li><strong>Google</strong> sends the emails with codes, and signs you in if you choose that.</li>
        <li><strong>GitHub</strong> keeps encrypted backups of the database for up to 90 days, and offers the Android app.</li>
        <li><strong>Frankfurter</strong> tells the app exchange rates. It gets only the two currencies and the date.</li>
      </ul>
      <p>You pay friends in your own UPI app. Splitmaar never touches the money, and does not see your bank account.</p>

      <h2>On your device</h2>
      <p>The app keeps you signed in, and keeps a copy of your data so that it opens without internet. Signing out deletes that copy.</p>

      <h2>Deleting your data</h2>
      <p>Open your profile and choose <strong>Delete account</strong>. This deletes your account, profile, personal expenses and budgets at once.</p>
      <p>What you added to a group stays there, including photos of bills, so that the balances of the others stay correct. You appear as “Deleted user”. Backups that still hold your data are gone after 90 days.</p>

      <h2>Questions</h2>
      <p>Reply to the email with your sign-up code, or write to the address that Google shows when you sign in with Google.</p>
    </article>
  </div>
</template>

<style scoped>
.text {
  display: grid;
  gap: 12px;
}

h2 {
  margin-top: 12px;
}

ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding-left: 20px;
}
</style>
