import React from 'react';
import { View, Text, TextInput, Switch } from 'react-native';
import { notify, confirmAction } from '../_actions';
import { CompanyShell, Card, Btn, H1, H3, H4, Sub, Small, C } from './_shell';

function Field({ label, value, onChangeText, placeholder }: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        style={{ height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink }}
      />
    </View>
  );
}

function Toggle({ label, hint, value, onValueChange }: { label: string; hint?: string; value: boolean; onValueChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
      <View style={{ flex: 1 }}>
        <H4>{label}</H4>
        {hint ? <Small style={{ marginTop: 2 }}>{hint}</Small> : null}
      </View>
      <Switch value={value} onValueChange={onValueChange} trackColor={{ false: C.bg3, true: C.primary }} />
    </View>
  );
}

export default function WebCompanySettingsScreen() {
  const [companyName, setCompanyName] = React.useState('Brooklyn Property Group');
  const [website, setWebsite] = React.useState('brooklynpropertygroup.com');
  const [email, setEmail] = React.useState('contact@brooklynpropertygroup.com');
  const [phone, setPhone] = React.useState('(718) 555-0142');

  const [notifNew, setNotifNew] = React.useState(true);
  const [notifTours, setNotifTours] = React.useState(true);
  const [notifWeekly, setNotifWeekly] = React.useState(false);
  const [autoMatch, setAutoMatch] = React.useState(true);

  const save = () => notify('Company profile saved');
  const onDelete = () => {
    if (confirmAction('Permanently delete this company account? This cannot be undone.')) {
      notify('Your account is scheduled for deletion');
    }
  };

  return (
    <CompanyShell activeKey="WebCompanySettings">
      <View style={{ marginBottom: 32 }}>
        <H1>Settings</H1>
        <Sub style={{ marginTop: 8 }}>Manage your company profile, notifications, and billing</Sub>
      </View>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 16 }}>Company Profile</H3>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <View style={{ flex: 1 }}>
            <Field label="Company Name" value={companyName} onChangeText={setCompanyName} />
            <Field label="Website" value={website} onChangeText={setWebsite} placeholder="example.com" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Contact Email" value={email} onChangeText={setEmail} />
            <Field label="Phone" value={phone} onChangeText={setPhone} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 }}>
          <Btn label="Save Changes" onPress={save} />
        </View>
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 8 }}>Notifications</H3>
        <Toggle label="New inquiries" hint="Get notified when a renter group inquires about a unit" value={notifNew} onValueChange={setNotifNew} />
        <Toggle label="Tour confirmations" hint="Receive updates when tours are booked or rescheduled" value={notifTours} onValueChange={setNotifTours} />
        <Toggle label="Weekly performance digest" hint="Summary of placements and revenue every Monday" value={notifWeekly} onValueChange={setNotifWeekly} />
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 8 }}>AI Auto-Fill</H3>
        <Toggle label="Enable AI Auto-Fill" hint="Let Pi AI auto-suggest renter groups for vacant listings" value={autoMatch} onValueChange={setAutoMatch} />
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 16 }}>Billing</H3>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <H4>Pro Plan · $299/month</H4>
            <Small>Renews May 1 · 10 seats included</Small>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Manage Plan" variant="outline" onPress={() => notify('Open billing portal')} />
            <Btn label="View Invoices" variant="ghost" onPress={() => notify('Showing past invoices')} />
          </View>
        </View>
      </Card>

      <Card>
        <H3 style={{ marginBottom: 8 }}>Danger Zone</H3>
        <Sub>Permanently delete your company account and all associated data.</Sub>
        <View style={{ marginTop: 14, alignItems: 'flex-start' }}>
          <Btn label="Delete Company Account" variant="outline" onPress={onDelete} />
        </View>
      </Card>
    </CompanyShell>
  );
}
