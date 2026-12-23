import React, { useState } from 'react';
import {
  SafeAreaView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  Factory,
  LayoutDashboard,
  MoreHorizontal,
  ShoppingBag,
  UserCog,
} from 'lucide-react-native';
import './global.css';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { isFirebaseConfigured } from '@/lib/firebase';
import { useMobileRealtimeData } from '@/hooks/useMobileRealtimeData';
import { DashboardScreen } from '@/screens/DashboardScreen';
import { OrdersScreen, type OrderTabKey } from '@/screens/OrdersScreen';
import { ProductionScreen } from '@/screens/ProductionScreen';
import { WorkersScreen } from '@/screens/WorkersScreen';
import { MoreScreen } from '@/screens/MoreScreen';
import { WorkerMobileShell } from '@/components/WorkerMobileShell';

const Tab = createBottomTabNavigator();
const navRef = createNavigationContainerRef<Record<string, undefined>>();

function MobileLoginScreen() {
  const { login, error } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleLogin = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      await login(email, password);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 justify-center bg-[#F5F7FB] px-6">
      <View className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
        <Text className="text-xs font-bold uppercase tracking-widest text-[#2454D6]">
          EXCELLENT CREATION
        </Text>
        <Text className="mt-0.5 text-[11px] font-medium text-[#64748B]">
          Manufacturing &amp; Wholesale ERP
        </Text>
        <Text className="mt-3 text-xl font-bold text-[#172554]">Sign In</Text>

        {!isFirebaseConfigured &&
          process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS !== 'true' && (
            <View className="mt-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3">
              <Text className="text-xs text-[#92400E]">
                Firebase credentials required: Set EXPO_PUBLIC_FIREBASE_* in
                apps/admin-mobile/.env
              </Text>
            </View>
          )}

        {(error || localError) && (
          <View className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3">
            <Text className="text-xs font-medium text-[#DC2626]">
              {error || localError}
            </Text>
          </View>
        )}

        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Email Address"
          placeholderTextColor="#94A3B8"
          autoCapitalize="none"
          keyboardType="email-address"
          className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3.5 py-3 text-sm text-[#172554]"
        />
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          placeholderTextColor="#94A3B8"
          secureTextEntry
          className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3.5 py-3 text-sm text-[#172554]"
        />
        <TouchableOpacity
          disabled={busy}
          onPress={handleLogin}
          className="mt-5 items-center rounded-xl bg-[#2454D6] py-3.5"
        >
          <Text className="text-sm font-bold text-white">
            {busy ? 'Signing in...' : 'Sign In'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function MobileMainShell() {
  const { profile, loading } = useAuth();
  const data = useMobileRealtimeData(profile);

  const [ordersTab, setOrdersTab] = useState<OrderTabKey>('All');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [prodDeptId, setProdDeptId] = useState<string>('ALL');

  if (loading) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-[#F5F7FB]">
        <View className="h-12 w-12 items-center justify-center rounded-xl bg-[#2454D6]">
          <Text className="text-lg font-extrabold text-white">EM</Text>
        </View>
        <Text className="mt-3 text-base font-bold tracking-wider text-[#172554]">
          EXCELLENT CREATION
        </Text>
        <Text className="mt-1 text-xs text-[#64748B]">
          Manufacturing &amp; Wholesale
        </Text>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return <MobileLoginScreen />;
  }

  if (profile.role === 'worker') {
    return (
      <WorkerMobileShell
        profile={profile}
        orders={data.orders}
        productionHistory={data.productionHistory}
        settings={data.settings}
      />
    );
  }

  const navigateToOrders = (tab?: string) => {
    const validTabs: OrderTabKey[] = [
      'All',
      'Open',
      'Urgent',
      'On Hold',
      'Cancelled',
      'Completed',
    ];
    if (tab && validTabs.includes(tab as OrderTabKey)) {
      setOrdersTab(tab as OrderTabKey);
    } else {
      setOrdersTab('All');
    }
    if (navRef.isReady()) navRef.navigate('Orders');
  };

  const navigateToOrderDetail = (orderId: string) => {
    setSelectedOrderId(orderId);
    if (navRef.isReady()) navRef.navigate('Orders');
  };

  const navigateToProduction = (deptId?: string) => {
    setProdDeptId(deptId || 'ALL');
    if (navRef.isReady()) navRef.navigate('Production');
  };

  return (
    <NavigationContainer ref={navRef}>
      <Tab.Navigator
        screenOptions={{
          headerShown: true,
          headerStyle: { backgroundColor: '#FFFFFF' },
          headerTintColor: '#172554',
          headerTitleStyle: { fontWeight: 'bold', fontSize: 16 },
          tabBarStyle: {
            backgroundColor: '#FFFFFF',
            borderTopColor: '#E2E8F0',
            height: 60,
            paddingBottom: 6,
          },
          tabBarActiveTintColor: '#2454D6',
          tabBarInactiveTintColor: '#64748B',
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        }}
      >
        <Tab.Screen
          name="Dashboard"
          options={{
            title: 'EXCELLENT CREATION',
            tabBarLabel: 'Dashboard',
            tabBarIcon: ({ color, size }) => (
              <LayoutDashboard color={color} size={size} />
            ),
          }}
        >
          {() => (
            <DashboardScreen
              orders={data.orders}
              payments={data.payments}
              expenses={data.expenses}
              departments={data.departments}
              settings={data.settings}
              adminName={profile.displayName}
              onOpenOrders={navigateToOrders}
              onOpenOrder={navigateToOrderDetail}
              onOpenProduction={navigateToProduction}
            />
          )}
        </Tab.Screen>

        <Tab.Screen
          name="Orders"
          options={{
            title: 'All Orders',
            tabBarLabel: 'Orders',
            tabBarIcon: ({ color, size }) => (
              <ShoppingBag color={color} size={size} />
            ),
          }}
        >
          {() => (
            <OrdersScreen
              orders={data.orders}
              customers={data.customers}
              products={data.products}
              departments={data.departments}
              workers={data.workers}
              payments={data.payments}
              settings={data.settings}
              initialTab={ordersTab}
              selectedOrderId={selectedOrderId}
              onClearSelectedOrder={() => setSelectedOrderId(null)}
            />
          )}
        </Tab.Screen>

        <Tab.Screen
          name="Production"
          options={{
            title: 'Production Board',
            tabBarLabel: 'Production',
            tabBarIcon: ({ color, size }) => (
              <Factory color={color} size={size} />
            ),
          }}
        >
          {() => (
            <ProductionScreen
              orders={data.orders}
              departments={data.departments}
              workers={data.workers}
              profile={profile}
              initialDepartmentId={prodDeptId}
              onOpenOrder={navigateToOrderDetail}
            />
          )}
        </Tab.Screen>

        <Tab.Screen
          name="Workers"
          options={{
            title: 'Workers & Departments',
            tabBarLabel: 'Workers',
            tabBarIcon: ({ color, size }) => (
              <UserCog color={color} size={size} />
            ),
          }}
        >
          {() => (
            <WorkersScreen
              workers={data.workers}
              departments={data.departments}
              orders={data.orders}
            />
          )}
        </Tab.Screen>

        <Tab.Screen
          name="More"
          options={{
            title: 'Operations & Modules',
            tabBarLabel: 'More',
            tabBarIcon: ({ color, size }) => (
              <MoreHorizontal color={color} size={size} />
            ),
          }}
        >
          {() => (
            <MoreScreen
              profile={profile}
              orders={data.orders}
              customers={data.customers}
              products={data.products}
              categories={data.categories}
              payments={data.payments}
              expenses={data.expenses}
              inventory={data.inventory}
              settings={data.settings}
            />
          )}
        </Tab.Screen>
      </Tab.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MobileMainShell />
    </AuthProvider>
  );
}
