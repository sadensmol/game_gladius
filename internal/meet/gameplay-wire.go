package meet

import (
	"unicode/utf8"

	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/reflect/protoreflect"
)

func strictGameplayWire(data []byte, message protoreflect.MessageDescriptor, depth int) bool {
	if depth > 10 { return false }
	seen := map[protoreflect.FieldNumber]bool{}
	oneofs := map[protoreflect.FullName]bool{}
	for len(data) > 0 {
		tag, size := protowire.ConsumeVarint(data)
		if size < 0 || size != protowire.SizeVarint(tag) || tag < 8 || tag > 1<<32-1 { return false }
		data = data[size:]
		number, wire := protowire.Number(tag>>3), protowire.Type(tag&7)
		field := message.Fields().ByNumber(number)
		if field == nil && !(depth == 0 && message.FullName() == "gladius.meet.v2.ClientFrame" && number >= 100 && number <= 127) { return false }
		if field != nil {
			if seen[number] && !field.IsList() { return false }
			seen[number] = true
			if oneof := field.ContainingOneof(); oneof != nil && !oneof.IsSynthetic() {
				if oneofs[oneof.FullName()] { return false }; oneofs[oneof.FullName()] = true
			}
			expected := protowire.VarintType
			switch field.Kind() {
			case protoreflect.DoubleKind, protoreflect.Fixed64Kind: expected = protowire.Fixed64Type
			case protoreflect.FloatKind, protoreflect.Fixed32Kind: expected = protowire.Fixed32Type
			case protoreflect.StringKind, protoreflect.BytesKind, protoreflect.MessageKind: expected = protowire.BytesType
			}
			if wire != expected { return false }
		}
		switch wire {
		case protowire.VarintType:
			value, n := protowire.ConsumeVarint(data)
			if n < 0 || n != protowire.SizeVarint(value) { return false }
			if field != nil {
				if field.Kind() == protoreflect.BoolKind && value > 1 { return false }
				if field.Kind() == protoreflect.EnumKind && (value > 1<<31-1 || field.Enum().Values().ByNumber(protoreflect.EnumNumber(value)) == nil) { return false }
				if (field.Kind() == protoreflect.Uint32Kind || field.Kind() == protoreflect.Sint32Kind) && value > 1<<32-1 { return false }
				if field.Kind() == protoreflect.Uint64Kind && value > 9007199254740991 { return false }
			}
			data = data[n:]
		case protowire.Fixed64Type:
			if len(data) < 8 { return false }; data = data[8:]
		case protowire.Fixed32Type:
			if len(data) < 4 { return false }; data = data[4:]
		case protowire.BytesType:
			length, n := protowire.ConsumeVarint(data)
			if n < 0 || n != protowire.SizeVarint(length) || length > uint64(len(data)-n) { return false }
			value := data[n:n+int(length)]
			if field != nil {
				if field.Kind() == protoreflect.StringKind && !utf8.Valid(value) { return false }
				if field.Kind() == protoreflect.MessageKind && !strictGameplayWire(value, field.Message(), depth+1) { return false }
			}
			data = data[n+int(length):]
		default: return false
		}
	}
	return true
}
